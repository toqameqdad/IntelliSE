window.IntelliSEReady.then(user => {
    if (!user) return;
    const $ = id => document.getElementById(id);

    const dashboard = user.role === "Admin"
        ? window.IntelliSERoutes.adminDashboard
        : window.IntelliSERoutes.dashboard;
    $("homeLink").href = dashboard;
    $("backLink").href = dashboard;
    $("fullName").value = user.fullName;
    $("accountEmail").value = user.email;

    $("profileForm").onsubmit = event => {
        event.preventDefault();
        $("profileMessage").textContent = "Profile updates are not connected yet.";
    };

    $("passwordForm").onsubmit = event => {
        event.preventDefault();
        $("passwordForm").reset();
        $("passwordMessage").textContent = "Password changes are not connected yet.";
    };

    $("deleteAccountButton").onclick = () => {
        $("deleteMessage").textContent = "";
        $("deletePassword").value = "";
        $("deleteDialog").showModal();
    };

    $("cancelDelete").onclick = () => $("deleteDialog").close();

    $("deleteForm").onsubmit = event => {
        event.preventDefault();
        const submit = $("deleteSubmit");
        if (submit.disabled) return;
        submit.disabled = true;
        submit.textContent = "Deleting…";
        $("deleteMessage").textContent = "";
        window.IntelliSEApi.request("/api/auth/me", {
            method: "DELETE",
            body: JSON.stringify({ currentPassword: $("deletePassword").value })
        }).then(() => {
            window.IntelliSEApi.invalidateCsrfToken();
            window.IntelliSE.clearProfile();
            location.replace(window.IntelliSERoutes.login);
        }).catch(error => {
            $("deleteMessage").textContent = error.status === 401
                ? "The current password is incorrect. Please try again."
                : error.message || "Unable to delete your account. Please try again.";
            submit.disabled = false;
            submit.textContent = "Delete Permanently";
        });
    };
});
