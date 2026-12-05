require("dotenv").config();

const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const path = require("path");
const mysql = require("mysql2/promise");

const app = express();
const PORT = 1234;

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: true
});

app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(
    session({
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false
    })
);

app.post("/login", async (req, res) => {
    const { username, password } = req.body;

    try {
        const [rows] = await pool.query(
            "SELECT * FROM users WHERE username = ?",
            [username]
        );
        const user = rows[0];

        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.redirect("/login.html?error=1");
        }

        req.session.user = {
            id: user.id,
            username: user.username,
            role: user.role,
            student_id: user.student_id
        };
        res.redirect("/");
    } catch (error) {
        console.error(error.message);
        res.redirect("/login.html?error=1");
    }
});

app.post("/logout", (req, res) => {
    req.session.destroy(() => {
        res.redirect("/login.html");
    });
});

app.use((req, res, next) => {
    if (req.path === "/login.html" || req.session.user) {
        return next();
    }
    if (req.path.startsWith("/api/")) {
        return res.status(401).json({ error: "ยังไม่ได้ล็อกอิน" });
    }
    res.redirect("/login.html");
});

function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.session.user.role)) {
            return res.status(403).json({ error: "คุณไม่มีสิทธิ์ทำรายการนี้" });
        }
        next();
    };
}


app.use(express.static(path.join(__dirname, "public")));

app.get("/api/me", (req, res) => {
    res.json(req.session.user);
});

app.get("/api/status", async (req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({ database: "connected" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ database: "error" });
    }
});

app.get("/api/students/count", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT COUNT(*) AS total FROM students");
        res.json({ total: rows[0].total });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ total: 0 });
    }
});
app.get("/api/students", async (req, res) => {
    const keyword = (req.query.q || "").trim();

    try {
        const [rows] = await pool.query(
            "SELECT id, student_code, full_name, major FROM students WHERE student_code LIKE ? OR full_name LIKE ? ORDER BY id",
            [`%${keyword}%`, `%${keyword}%`]
        );
        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.get("/api/students/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT id, student_code, full_name, major FROM students WHERE id = ?",
            [req.params.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: "ไม่พบนักศึกษา" });
        }
        res.json(rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.post("/api/students", requireRole("mentor"), async (req, res) => {
    const { student_code, full_name, major } = req.body;

    if (!student_code || !full_name) {
        return res.status(400).json({ error: "กรุณากรอกรหัสนักศึกษาและชื่อ" });
    }

    try {
        await pool.query(
            "INSERT INTO students (student_code, full_name, major) VALUES (?, ?, ?)",
            [student_code.trim(), full_name.trim(), (major || "").trim()]
        );
        res.status(201).json({ message: "เพิ่มนักศึกษาสำเร็จ" });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "รหัสนักศึกษานี้มีอยู่แล้ว" });
        }
        console.error(error.message);
        res.status(500).json({ error: "เพิ่มข้อมูลไม่สำเร็จ" });
    }
});

app.put("/api/students/:id", requireRole("mentor"), async (req, res) => {
    const { student_code, full_name, major } = req.body;

    if (!student_code || !full_name) {
        return res.status(400).json({ error: "กรุณากรอกรหัสนักศึกษาและชื่อ" });
    }

    try {
        const [result] = await pool.query(
            "UPDATE students SET student_code = ?, full_name = ?, major = ? WHERE id = ?",
            [student_code.trim(), full_name.trim(), (major || "").trim(), req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบนักศึกษา" });
        }
        res.json({ message: "แก้ไขข้อมูลสำเร็จ" });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "รหัสนักศึกษานี้มีอยู่แล้ว" });
        }
        console.error(error.message);
        res.status(500).json({ error: "แก้ไขข้อมูลไม่สำเร็จ" });
    }
});

app.delete("/api/students/:id", requireRole("mentor"), async (req, res) => {
    try {
        const [result] = await pool.query(
            "DELETE FROM students WHERE id = ?",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบนักศึกษา" });
        }
        res.json({ message: "ลบนักศึกษาสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ลบข้อมูลไม่สำเร็จ" });
    }
});

app.get("/api/companies", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT id, name, address, contact_name, contact_phone FROM companies ORDER BY id"
        );
        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.post("/api/companies", requireRole("mentor"), async (req, res) => {
    const { name, address, contact_name, contact_phone } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ error: "กรุณากรอกชื่อสถานประกอบการ" });
    }

    try {
        await pool.query(
            "INSERT INTO companies (name, address, contact_name, contact_phone) VALUES (?, ?, ?, ?)",
            [name.trim(), (address || "").trim(), (contact_name || "").trim(), (contact_phone || "").trim()]
        );
        res.status(201).json({ message: "เพิ่มสถานประกอบการสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "เพิ่มข้อมูลไม่สำเร็จ" });
    }
});

app.put("/api/companies/:id", requireRole("mentor"), async (req, res) => {
    const { name, address, contact_name, contact_phone } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ error: "กรุณากรอกชื่อสถานประกอบการ" });
    }

    try {
        const [result] = await pool.query(
            "UPDATE companies SET name = ?, address = ?, contact_name = ?, contact_phone = ? WHERE id = ?",
            [name.trim(), (address || "").trim(), (contact_name || "").trim(), (contact_phone || "").trim(), req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบสถานประกอบการ" });
        }
        res.json({ message: "แก้ไขข้อมูลสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "แก้ไขข้อมูลไม่สำเร็จ" });
    }
});

app.delete("/api/companies/:id", requireRole("mentor"), async (req, res) => {
    try {
        const [result] = await pool.query(
            "DELETE FROM companies WHERE id = ?",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบสถานประกอบการ" });
        }
        res.json({ message: "ลบสถานประกอบการสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ลบข้อมูลไม่สำเร็จ" });
    }
});

app.get("/api/applications", async (req, res) => {
    const user = req.session.user;

    try {
        let sql = `
            SELECT a.id, a.status, a.note, a.created_at,
                   s.full_name AS student_name, s.student_code,
                   c.name AS company_name
            FROM applications a
            JOIN students s ON a.student_id = s.id
            JOIN companies c ON a.company_id = c.id
        `;
        const params = [];

        if (user.role !== "mentor") {
            sql += " WHERE a.student_id = ?";
            params.push(user.student_id);
        }

        sql += " ORDER BY a.id DESC";

        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.post("/api/applications", requireRole("student"), async (req, res) => {
    const studentId = req.session.user.student_id;
    const { company_id, note } = req.body;

    if (!studentId) {
        return res.status(400).json({ error: "บัญชีนี้ยังไม่ได้เชื่อมกับนักศึกษา" });
    }
    if (!company_id) {
        return res.status(400).json({ error: "กรุณาเลือกสถานประกอบการ" });
    }

    try {
        const [existing] = await pool.query(
            "SELECT id FROM applications WHERE student_id = ? AND company_id = ? AND status = 'pending'",
            [studentId, company_id]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: "คุณมีใบสมัครที่รอตรวจสอบกับสถานประกอบการนี้อยู่แล้ว" });
        }

        await pool.query(
            "INSERT INTO applications (student_id, company_id, note) VALUES (?, ?, ?)",
            [studentId, company_id, (note || "").trim()]
        );
        res.status(201).json({ message: "ส่งใบสมัครสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ส่งใบสมัครไม่สำเร็จ" });
    }
});

app.put("/api/applications/:id/status", requireRole("mentor"), async (req, res) => {
    const { status } = req.body;

    if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({ error: "สถานะไม่ถูกต้อง" });
    }

    try {
        const [result] = await pool.query(
            "UPDATE applications SET status = ? WHERE id = ?",
            [status, req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบใบสมัคร" });
        }
        res.json({ message: "เปลี่ยนสถานะสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "เปลี่ยนสถานะไม่สำเร็จ" });
    }
});

app.get("/api/reports", async (req, res) => {
    const user = req.session.user;

    try {
        let sql = `
            SELECT r.id, r.week_number, r.content, r.mentor_comment, r.created_at,
                   s.full_name AS student_name, s.student_code,
                   c.name AS company_name
            FROM progress_reports r
            JOIN students s ON r.student_id = s.id
            JOIN applications a ON r.application_id = a.id
            JOIN companies c ON a.company_id = c.id
        `;
        const params = [];

        if (user.role !== "mentor") {
            sql += " WHERE r.student_id = ?";
            params.push(user.student_id);
        }

        sql += " ORDER BY r.week_number DESC, r.id DESC";

        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.post("/api/reports", requireRole("student"), async (req, res) => {
    const studentId = req.session.user.student_id;
    const weekNumber = parseInt(req.body.week_number, 10);
    const content = (req.body.content || "").trim();

    if (!studentId) {
        return res.status(400).json({ error: "บัญชีนี้ยังไม่ได้เชื่อมกับนักศึกษา" });
    }
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 52) {
        return res.status(400).json({ error: "สัปดาห์ต้องเป็นตัวเลข 1-52" });
    }
    if (!content) {
        return res.status(400).json({ error: "กรุณากรอกเนื้อหารายงาน" });
    }

    try {
        const [approved] = await pool.query(
            "SELECT id FROM applications WHERE student_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 1",
            [studentId]
        );
        if (approved.length === 0) {
            return res.status(403).json({ error: "ต้องมีใบสมัครที่ได้รับอนุมัติก่อนจึงจะส่งรายงานได้" });
        }

        await pool.query(
            "INSERT INTO progress_reports (student_id, application_id, week_number, content) VALUES (?, ?, ?, ?)",
            [studentId, approved[0].id, weekNumber, content]
        );
        res.status(201).json({ message: "ส่งรายงานสำเร็จ" });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "คุณส่งรายงานสัปดาห์นี้ไปแล้ว" });
        }
        console.error(error.message);
        res.status(500).json({ error: "ส่งรายงานไม่สำเร็จ" });
    }
});

app.put("/api/reports/:id/comment", requireRole("mentor"), async (req, res) => {
    const comment = (req.body.comment || "").trim();

    try {
        const [result] = await pool.query(
            "UPDATE progress_reports SET mentor_comment = ? WHERE id = ?",
            [comment || null, req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "ไม่พบรายงาน" });
        }
        res.json({ message: "บันทึกความเห็นสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "บันทึกความเห็นไม่สำเร็จ" });
    }
});

app.get("/api/dashboard", requireRole("mentor"), async (req, res) => {
    try {
        const [statusRows] = await pool.query(
            "SELECT status, COUNT(*) AS total FROM applications GROUP BY status"
        );
        const applications = { pending: 0, approved: 0, rejected: 0 };
        statusRows.forEach((row) => {
            applications[row.status] = Number(row.total);
        });

        const [[reportRow]] = await pool.query(
            "SELECT COUNT(*) AS total, COALESCE(SUM(mentor_comment IS NULL), 0) AS no_comment FROM progress_reports"
        );

        const [[noApplicationRow]] = await pool.query(
            "SELECT COUNT(*) AS total FROM students s WHERE NOT EXISTS (SELECT 1 FROM applications a WHERE a.student_id = s.id)"
        );

        const [[evaluationRow]] = await pool.query(
            "SELECT COUNT(*) AS total, AVG(score) AS average FROM evaluations"
        );

        const [companies] = await pool.query(
            `SELECT c.name, COUNT(a.id) AS total
             FROM companies c
             LEFT JOIN applications a ON a.company_id = c.id
             GROUP BY c.id, c.name
             ORDER BY total DESC, c.name`
        );

        res.json({
            applications,
            reports: {
                total: Number(reportRow.total),
                noComment: Number(reportRow.no_comment)
            },
            studentsWithoutApplication: Number(noApplicationRow.total),
            evaluations: {
                total: Number(evaluationRow.total),
                average: evaluationRow.average === null
                    ? null
                    : Number(Number(evaluationRow.average).toFixed(1))
            },
            companies: companies.map((c) => ({ name: c.name, total: Number(c.total) }))
        });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.get("/api/evaluations", async (req, res) => {
    const user = req.session.user;

    try {
        let sql = `
            SELECT a.id AS application_id, s.full_name AS student_name, s.student_code,
                   c.name AS company_name, e.score, e.comment
            FROM applications a
            JOIN students s ON a.student_id = s.id
            JOIN companies c ON a.company_id = c.id
            LEFT JOIN evaluations e ON e.application_id = a.id
            WHERE a.status = 'approved'
        `;
        const params = [];

        if (user.role !== "mentor") {
            sql += " AND a.student_id = ?";
            params.push(user.student_id);
        }

        sql += " ORDER BY a.id DESC";

        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "ดึงข้อมูลไม่สำเร็จ" });
    }
});

app.put("/api/evaluations/:applicationId", requireRole("mentor"), async (req, res) => {
    const score = Number(req.body.score);
    const comment = (req.body.comment || "").trim();

    if (!Number.isInteger(score) || score < 0 || score > 100) {
        return res.status(400).json({ error: "คะแนนต้องเป็นจำนวนเต็ม 0-100" });
    }

    try {
        const [apps] = await pool.query(
            "SELECT id FROM applications WHERE id = ? AND status = 'approved'",
            [req.params.applicationId]
        );
        if (apps.length === 0) {
            return res.status(404).json({ error: "ไม่พบใบสมัครที่อนุมัติแล้ว" });
        }

        await pool.query(
            `INSERT INTO evaluations (application_id, score, comment)
             VALUES (?, ?, ?) AS new_row
             ON DUPLICATE KEY UPDATE score = new_row.score, comment = new_row.comment`,
            [req.params.applicationId, score, comment || null]
        );
        res.json({ message: "บันทึกผลประเมินสำเร็จ" });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: "บันทึกผลประเมินไม่สำเร็จ" });
    }
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});