const userName = document.getElementById("userName");
const errorMessage = document.getElementById("errorMessage");
const companyTableBody = document.getElementById("companyTableBody");

async function loadUser() {
    try {
        const response = await fetch("/api/me");
        const user = await response.json();
        const roleThai = user.role === "student" ? "นักศึกษา" : "พี่เลี้ยง";
        userName.textContent = `${user.username} (${roleThai})`;
    } catch (error) {
        userName.textContent = "";
    }
}

async function loadDashboard() {
    try {
        const response = await fetch("/api/dashboard");
        const data = await response.json();

        if (!response.ok) {
            errorMessage.textContent = data.error;
            companyTableBody.innerHTML = "";
            return;
        }

        document.getElementById("pendingCount").textContent = data.applications.pending;
        document.getElementById("approvedCount").textContent = data.applications.approved;
        document.getElementById("rejectedCount").textContent = data.applications.rejected;
        document.getElementById("reportTotal").textContent = data.reports.total;
        document.getElementById("reportNoComment").textContent = data.reports.noComment;
        document.getElementById("noApplicationCount").textContent = data.studentsWithoutApplication;
        document.getElementById("evaluationTotal").textContent = data.evaluations.total;
        document.getElementById("evaluationAverage").textContent =
            data.evaluations.average === null ? "-" : data.evaluations.average;

        companyTableBody.innerHTML = "";

        if (data.companies.length === 0) {
            companyTableBody.innerHTML = '<tr><td colspan="2">ยังไม่มีสถานประกอบการ</td></tr>';
            return;
        }

        data.companies.forEach((company) => {
            const row = document.createElement("tr");

            const nameCell = document.createElement("td");
            nameCell.textContent = company.name;

            const totalCell = document.createElement("td");
            totalCell.textContent = company.total;

            row.appendChild(nameCell);
            row.appendChild(totalCell);
            companyTableBody.appendChild(row);
        });
    } catch (error) {
        errorMessage.textContent = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้";
    }
}

loadUser();
loadDashboard();