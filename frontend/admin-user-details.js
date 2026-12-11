(() => {
    const $ = id => document.getElementById(id);
    const read = (key, fallback) =>
        JSON.parse(localStorage.getItem(key)) || fallback;

    const session = read("loggedInUser", null);
    const selectedEmail = localStorage.getItem("selectedAdminUser");

    let users = read("users", []);
    let projects = read("intelliSEProjects", []);

    const admin = users.find(u => u.email === session?.email);
    const user = users.find(u => u.email === selectedEmail);

    $("adminLogoutButton").onclick = () => {
        localStorage.removeItem("loggedInUser");
        location.href = "login.html";
    };

    if (!session) {
        location.replace("login.html");
        return;
    }

    if (admin?.role !== "Admin") {
        $("adminAccessDenied").hidden = false;
        return;
    }

    if (!user) {
        $("adminErrorMessage").textContent = "User not found.";
        $("adminErrorMessage").hidden = false;
        return;
    }

    const isSelf = user.email === admin.email;

    function showMessage(id, message) {
        $(id).textContent = message;
        $(id).hidden = !message;
    }

    function renderDetails() {
        const role = user.role || "User";

        $("adminDetailsContent").hidden = false;
        $("detailFullName").textContent = user.fullName;
        $("detailEmail").textContent = user.email;
        $("detailRole").textContent = role;
        $("detailRoleSelect").value = role;

        $("detailCreatedAt").textContent = user.createdAt
            ? new Date(user.createdAt).toLocaleDateString("en-GB")
            : "Not available";

        $("detailProjectCount").textContent = projects.filter(
            p => p.ownerEmail === user.email
        ).length;

        $("detailRoleSelect").disabled = isSelf;
        $("saveRoleButton").disabled = isSelf;
        $("deleteUserButton").disabled = isSelf;

        if (isSelf) {
            showMessage("roleWarning", "You cannot change your own role.");
            showMessage("deleteWarning", "You cannot delete your own account.");
        }
    }

    function canManageUser() {
        const currentUsers = read("users", []);
        return currentUsers.some(u =>
            u.email === session.email && u.role === "Admin"
        ) && !isSelf;
    }

    $("saveRoleButton").onclick = () => {
        if (!canManageUser()) return;

        users = read("users", []);
        const target = users.find(u => u.email === selectedEmail);
        if (!target) return;

        target.role = $("detailRoleSelect").value;
        localStorage.setItem("users", JSON.stringify(users));

        user.role = target.role;
        renderDetails();

        showMessage("roleSuccess", "User role updated successfully.");
    };

    function canDeleteUser() {
        if (!canManageUser()) return false;

        users = read("users", []);
        const target = users.find(u => u.email === selectedEmail);
        if (!target) return false;

        const adminCount = users.filter(u => u.role === "Admin").length;

        if (target.role === "Admin" && adminCount <= 1) {
            showMessage("deleteWarning",
                "The last administrator cannot be deleted.");
            return false;
        }

        return true;
    }

    $("deleteUserButton").onclick = () => {
        if (!canDeleteUser()) return;

        $("deleteConfirmationMessage").textContent =
            `Permanently delete ${user.fullName} and all associated data?`;

        $("deleteUserDialog").showModal();
    };

    $("cancelDeleteButton").onclick = () => {
        $("deleteUserDialog").close();
    };

    $("confirmDeleteButton").onclick = () => {
        if (!canDeleteUser()) return;

        projects = read("intelliSEProjects", []);

        const ownedProjects = projects.filter(
            p => p.ownerEmail === user.email
        );

        const prefixes = [
            "requirements",
            "approvedRequirements",
            "requirementVersions",
            "srsDraft",
            "approvedSrs",
            "srsVersions",
            "diagramDraft",
            "approvedDiagram",
            "diagramHistory",
            "methodologyDraft",
            "approvedMethodology",
            "methodologyHistory",
            "sdlcDraft",
            "approvedSdlc",
            "sdlcHistory"
        ];

        ownedProjects.forEach(project => {
            prefixes.forEach(prefix => {
                const key = `${prefix}_${project.id}`;

                localStorage.removeItem(key);

                if (["diagramDraft", "approvedDiagram",
                     "diagramHistory"].includes(prefix)) {
                    ["context", "useCase", "activity", "object"]
                        .forEach(type =>
                            localStorage.removeItem(`${key}_${type}`)
                        );
                }
            });
        });

        projects = projects.filter(p => p.ownerEmail !== user.email);
        users = users.filter(u => u.email !== user.email);

        localStorage.setItem("intelliSEProjects", JSON.stringify(projects));
        localStorage.setItem("users", JSON.stringify(users));
        localStorage.removeItem("selectedAdminUser");

        location.href = "admin-dashboard.html";
    };

    renderDetails();
})();