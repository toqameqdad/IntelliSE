(() => {
    const routes = window.IntelliSERoutes;
    const page = location.pathname.split("/").filter(Boolean).pop()?.toLowerCase().replace(/\.html$/, "") || "";
    const publicPages = ["", "index.html", "login.html", "signup.html"];
    const isProtectedPage = !publicPages.includes(page);

    window.IntelliSE.isProtectedPage = isProtectedPage;
    window.IntelliSEReady = (async () => {
        window.IntelliSEAuthError = null;
        if (!isProtectedPage) return window.IntelliSE.currentUser;

        try {
            const cachedProfile = window.IntelliSE.currentUser;
            const user = await window.IntelliSE.getCurrentUser();
            if (!cachedProfile && sessionStorage.getItem("intelliSEProfileReloaded") !== "true") {
                sessionStorage.setItem("intelliSEProfileReloaded", "true");
                location.reload();
            }
            return user;
        } catch (error) {
            window.IntelliSEAuthError = error;
            if (error?.status === 401) {
                window.IntelliSE.clearProfile();
                location.replace(routes.login);
            }
            return null;
        }
    })();
})();
