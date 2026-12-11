(() => {
    const $ = id => document.getElementById(id);

    const read = (key, fallback) =>
        JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));

    const session = read("loggedInUser", null);
    let users = read("users", []);

    let user = users.find(u => u.email === session?.email);

    if (!user) {
        window.location.replace("login.html");
        return;
    }

    const dashboard = user.role === "Admin"
        ? "admin-dashboard.html"
        : "dashboard.html";

    $("homeLink").href = dashboard;
    $("backLink").href = dashboard;

    $("fullName").value = user.fullName;
    $("accountEmail").value = user.email;

    function message(id, text, success = false) {
        $(id).textContent = text;
        $(id).style.color = success ? "#238636" : "#c0392b";
    }

    function refreshUser() {
        users = read("users", []);
        user = users.find(u => u.email === session.email);

        if (!user) {
            window.location.replace("login.html");
            return false;
        }

        return true;
    }

    function saveUser() {
        localStorage.setItem("users", JSON.stringify(users));

        localStorage.setItem("loggedInUser", JSON.stringify({
            fullName: user.fullName,
            email: user.email,
            role: user.role || "User"
        }));
    }

    $("logoutButton").onclick = () => {
        localStorage.removeItem("loggedInUser");
        window.location.href = "login.html";
    };

    // Update full name
    $("profileForm").onsubmit = event => {
        event.preventDefault();

        if (!refreshUser()) return;

        const name = $("fullName").value.trim();

        if (!name) {
            message("profileMessage", "Full name is required.");
            return;
        }

        user.fullName = name;
        saveUser();

        message("profileMessage", "Profile updated successfully.", true);
    };

    // Change password
    $("passwordForm").onsubmit = event => {
        event.preventDefault();

        if (!refreshUser()) return;

        const current = $("currentPassword").value;
        const password = $("newPassword").value;
        const confirm = $("confirmPassword").value;

        if (current !== user.password) {
            message("passwordMessage", "Current password is incorrect.");
            return;
        }

        if (password.length < 8 ||
            !/[a-zA-Z]/.test(password) ||
            !/[0-9]/.test(password)) {

            message("passwordMessage",
                "Password must contain at least 8 characters, including a letter and a number.");
            return;
        }

        if (password !== confirm) {
            message("passwordMessage", "Passwords do not match.");
            return;
        }

        user.password = password;
        saveUser();

        $("passwordForm").reset();

        message("passwordMessage", "Password updated successfully.", true);
    };

    // Delete account dialog
    $("deleteAccountButton").onclick = () => {
        $("deleteForm").reset();
        $("deleteMessage").textContent = "";
        $("deleteDialog").showModal();
    };

    $("cancelDelete").onclick = () => {
        $("deleteDialog").close();
    };

    // Permanently delete account
    $("deleteForm").onsubmit = event => {
        event.preventDefault();

        if (!refreshUser()) return;

        if ($("deletePassword").value !== user.password) {
            message("deleteMessage", "Current password is incorrect.");
            return;
        }

        if (user.role === "Admin" &&
            users.filter(u => u.role === "Admin").length <= 1) {

            message("deleteMessage", "The last administrator cannot be deleted.");
            return;
        }

        const projects = read("intelliSEProjects", []);

        const owned = projects.filter(p =>
            p.ownerEmail?.toLowerCase() === user.email.toLowerCase()
        );

        const keys = [
            "requirements", "approvedRequirements", "requirementVersions",
            "srsDraft", "approvedSrs", "srsVersions",
            "methodologyDraft", "approvedMethodology", "methodologyHistory",
            "sdlcDraft", "approvedSdlc", "sdlcHistory"
        ];

        const diagrams = ["context", "useCase", "activity", "object"];

        owned.forEach(project => {
            keys.forEach(key =>
                localStorage.removeItem(`${key}_${project.id}`)
            );

            diagrams.forEach(type => {
                ["diagramDraft", "approvedDiagram", "diagramHistory"]
                    .forEach(key =>
                        localStorage.removeItem(`${key}_${project.id}_${type}`)
                    );
            });
        });

        localStorage.setItem("intelliSEProjects", JSON.stringify(
            projects.filter(p => !owned.includes(p))
        ));

        localStorage.setItem("users", JSON.stringify(
            users.filter(u => u.email !== user.email)
        ));

        localStorage.removeItem("loggedInUser");
        localStorage.removeItem("selectedIntelliSEProject");
        localStorage.removeItem("selectedAdminUser");

        window.location.replace("signup.html");
    };
})();