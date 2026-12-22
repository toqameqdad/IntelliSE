window.IntelliSERequireAdmin().then(async session => {
    if (!session) return;
    const $ = id => document.getElementById(id);

    if (session.role !== "Admin") {
        $("adminAccessDenied").hidden = false;
        return;
    }

    const content = $("adminDashboardContent");
    const loading = $("adminLoadingState");
    const errorMessage = $("adminErrorMessage");
    const emptyState = $("adminEmptyState");
    let users = [];
    let selectedForDeletion = null;
    const deleteDialog = $("adminDeleteDialog");

    content.hidden = false;

    function renderUsers() {
        const search = $("adminSearchInput").value.trim().toLowerCase();
        const roleFilter = $("adminRoleFilter").value;
        const filtered = users.filter(user => {
            const role = user.role || "User";
            const matchesSearch = `${user.fullName} ${user.email}`.toLowerCase().includes(search);
            return matchesSearch && (roleFilter === "all" || role.toLowerCase() === roleFilter);
        });

        const tbody = $("adminUsersTableBody");
        tbody.replaceChildren();
        filtered.forEach(user => {
            const row = tbody.insertRow();
            row.insertCell().textContent = user.fullName;
            row.insertCell().textContent = user.email;

            const role = user.role || "User";
            const badge = document.createElement("span");
            badge.className = `admin-role-badge ${role.toLowerCase()}`;
            badge.textContent = role;
            row.insertCell().appendChild(badge);
            row.insertCell().textContent = user.status || "Unknown";
            row.insertCell().textContent = String(user.projectCount ?? 0);

            const button = document.createElement("button");
            button.type = "button";
            button.className = "admin-view-button";
            button.textContent = "View Details";
            button.addEventListener("click", () => {
                window.location.href = window.IntelliSERoutes.adminUserDetailsUrl(user.id);
            });
            const actions = row.insertCell();
            actions.appendChild(button);
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "admin-danger-button";
            deleteButton.textContent = "Delete User";
            deleteButton.addEventListener("click", () => {
                selectedForDeletion = user;
                $("adminDeleteIdentity").textContent = `${user.fullName} · ${user.email}`;
                $("adminDeleteMessage").textContent = "";
                $("adminDeleteConfirm").disabled = false;
                $("adminDeleteConfirm").textContent = "Delete Permanently";
                deleteDialog.showModal();
            });
            actions.appendChild(deleteButton);
        });

        $("adminUserCount").textContent = `${filtered.length} Users`;
        emptyState.hidden = filtered.length !== 0;
        emptyState.querySelector("h3").textContent = users.length ? "No Users Found" : "No Registered Users";
        emptyState.querySelector("p").textContent = users.length
            ? "No users match your search or selected role."
            : "There are no user accounts to display.";
    }

    $("adminSearchInput").addEventListener("input", renderUsers);
    $("adminRoleFilter").addEventListener("change", renderUsers);
    $("adminDeleteCancel").addEventListener("click", () => deleteDialog.close());
    $("adminDeleteConfirm").addEventListener("click", async event => {
        const button = event.currentTarget;
        if (!selectedForDeletion || button.disabled) return;
        button.disabled = true;
        button.textContent = "Deleting…";
        $("adminDeleteMessage").textContent = "";
        try {
            await window.IntelliSEApi.request(`/api/admin/users/${selectedForDeletion.id}`, { method: "DELETE" });
            users = users.filter(user => user.id !== selectedForDeletion.id);
            selectedForDeletion = null;
            deleteDialog.close();
            renderUsers();
            try {
                const refreshed = await window.IntelliSEApi.request("/api/admin/users");
                if (Array.isArray(refreshed)) {
                    users = refreshed;
                    renderUsers();
                }
            } catch {
                // The local list is already updated from the successful delete response.
            }
        } catch (error) {
            $("adminDeleteMessage").textContent = error.message || "Unable to delete this account. Please try again.";
            button.disabled = false;
            button.textContent = "Delete Permanently";
        }
    });

    try {
        const response = await window.IntelliSEApi.request("/api/admin/users");
        if (!Array.isArray(response)) throw new Error("The server returned an unexpected users response.");
        users = response.map(user => ({
            id: user.id,
            fullName: user.fullName || "",
            email: user.email || "",
            role: user.role || "User",
            status: user.status || "Unknown",
            projectCount: Number.isFinite(user.projectCount) ? user.projectCount : 0
        }));
        renderUsers();
    } catch (error) {
        if (error.status === 401) {
            window.IntelliSE.clearProfile();
            location.replace(window.IntelliSERoutes.login);
            return;
        }
        errorMessage.textContent = error.status === 403
            ? "Your account is not authorized to view registered users."
            : error.message || "Unable to load registered users. Please try again.";
        errorMessage.hidden = false;
        emptyState.hidden = true;
    } finally {
        loading.hidden = true;
    }
});
