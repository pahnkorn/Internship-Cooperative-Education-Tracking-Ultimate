const userName = document.getElementById("userName");
const evaluationTableBody = document.getElementById("evaluationTableBody");

let currentUser = null;

async function loadUser() {
    try {
        const response = await fetch("/api/me");
        currentUser = await response.json();
        const roleThai = currentUser.role === "student" ? "นักศึกษา" : "พี่เลี้ยง";
        userName.textContent = `${currentUser.username} (${roleThai})`;
    } catch (error) {
        userName.textContent = "";
    }
}

async function loadEvaluations() {
    try {
        const response = await fetch("/api/evaluations");
        const evaluations = await response.json();

        evaluationTableBody.innerHTML = "";

        if (evaluations.length === 0) {
            evaluationTableBody.innerHTML = '<tr><td colspan="5">ยังไม่มีใบสมัครที่ได้รับอนุมัติ</td></tr>';
            return;
        }

        evaluations.forEach((item) => {
            const row = document.createElement("tr");

            const studentCell = document.createElement("td");
            studentCell.textContent = `${item.student_name} (${item.student_code})`;

            const companyCell = document.createElement("td");
            companyCell.textContent = item.company_name;

            const scoreCell = document.createElement("td");
            scoreCell.textContent = item.score === null ? "ยังไม่ประเมิน" : item.score;

            const commentCell = document.createElement("td");
            commentCell.textContent = item.comment || "-";

            const actionCell = document.createElement("td");
            if (currentUser && currentUser.role === "mentor") {
                const button = document.createElement("button");
                button.textContent = item.score === null ? "ให้คะแนน" : "แก้ไข";
                button.className = "btn-small";
                button.addEventListener("click", () => evaluate(item));
                actionCell.appendChild(button);
            }

            row.appendChild(studentCell);
            row.appendChild(companyCell);
            row.appendChild(scoreCell);
            row.appendChild(commentCell);
            row.appendChild(actionCell);
            evaluationTableBody.appendChild(row);
        });
    } catch (error) {
        evaluationTableBody.innerHTML = '<tr><td colspan="5">โหลดข้อมูลไม่สำเร็จ</td></tr>';
    }
}

async function evaluate(item) {
    const score = prompt("คะแนน (0-100):", item.score === null ? "" : item.score);
    if (score === null) return;
    const comment = prompt("ความเห็น (ไม่บังคับ):", item.comment || "");
    if (comment === null) return;

    const response = await fetch(`/api/evaluations/${item.application_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score, comment })
    });
    const data = await response.json();

    if (response.ok) {
        loadEvaluations();
    } else {
        alert(data.error);
    }
}

async function init() {
    await loadUser();
    loadEvaluations();
}

init();

