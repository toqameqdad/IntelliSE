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
        $("deleteMessage").textContent = "Account deletion is not connected yet.";
        $("deleteDialog").showModal();
    };

    $("cancelDelete").onclick = () => $("deleteDialog").close();

    $("deleteForm").onsubmit = event => {
        event.preventDefault();
        $("deleteMessage").textContent = "Account deletion is not connected yet.";
    };
});
