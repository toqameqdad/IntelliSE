(() => {
    const $ = id => document.getElementById(id);

    const read = (key, fallback) =>
        JSON.parse(localStorage.getItem(key)) || fallback;

    const users = read("users", []);
    const projects = read("intelliSEProjects", []);
    const session = read("loggedInUser", null);

    const admin = users.find(user => user.email === session?.email);

    $("adminLogoutButton").onclick = () => {
        localStorage.removeItem("loggedInUser");
        window.location.href = "login.html";
    };

    if (!session) {
        window.location.replace("login.html");
        return;
    }

    if (admin?.role !== "Admin") {
        $("adminAccessDenied").hidden = false;
        return;
    }

    $("adminDashboardContent").hidden = false;

    function renderUsers() {
        const search = $("adminSearchInput").value.trim().toLowerCase();
        const filter = $("adminRoleFilter").value;

        const filtered = users.filter(user => {
            const role = user.role || "User";

            const matchesSearch =
                user.fullName.toLowerCase().includes(search) ||
                user.email.toLowerCase().includes(search);

            return matchesSearch &&
                (filter === "all" || role.toLowerCase() === filter);
        });

        const tbody = $("adminUsersTableBody");
        tbody.replaceChildren();

        filtered.forEach(user => {
            const role = user.role || "User";

            const projectCount = projects.filter(project =>
                project.ownerEmail === user.email
            ).length;

            const row = tbody.insertRow();

            row.insertCell().textContent = user.fullName;
            row.insertCell().textContent = user.email;

            const badge = document.createElement("span");
            badge.className = `admin-role-badge ${role.toLowerCase()}`;
            badge.textContent = role;
            row.insertCell().appendChild(badge);

            row.insertCell().textContent = projectCount;

            const button = document.createElement("button");
            button.className = "admin-view-button";
            button.textContent = "View Details";

            button.onclick = () => {
                localStorage.setItem("selectedAdminUser", user.email);
                window.location.href = "admin-user-details.html";
            };

            row.insertCell().appendChild(button);
        });

        $("adminUserCount").textContent = `${filtered.length} Users`;
        $("adminEmptyState").hidden = filtered.length !== 0;
    }

    $("adminSearchInput").addEventListener("input", renderUsers);
    $("adminRoleFilter").addEventListener("change", renderUsers);

    renderUsers();
})();