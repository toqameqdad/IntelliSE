window.IntelliSERequireAdmin = async function () {
    const user = await window.IntelliSEReady;
    if (user?.role === "Admin") return user;
    if (user) location.replace(window.IntelliSERoutes.dashboard);
    return null;
};
