(() => {
    const profileKey = "intelliSEUserProfile";

    function readProfile() {
        try {
            return JSON.parse(sessionStorage.getItem(profileKey));
        } catch {
            return null;
        }
    }

    function storeProfile(user) {
        const profile = {
            id: user.id,
            fullName: user.fullName || [user.firstName, user.lastName].filter(Boolean).join(" "),
            email: user.email,
            role: user.role
        };
        sessionStorage.setItem(profileKey, JSON.stringify(profile));
        window.IntelliSE.currentUser = profile;
        return profile;
    }

    const service = {
        currentUser: readProfile(),
        async register(details) {
            try {
                const user = await window.IntelliSEApi.request("/api/auth/register", {
                    method: "POST",
                    body: JSON.stringify(details)
                });
                window.IntelliSEApi.invalidateCsrfToken();
                return storeProfile(user);
            } catch (error) {
                if (error.status === 409) {
                    error.code = "duplicate-email";
                    error.message = "This email address is already registered.";
                }
                throw error;
            }
        },
        async login(details) {
            try {
                const user = await window.IntelliSEApi.request("/api/auth/login", {
                    method: "POST",
                    body: JSON.stringify(details)
                });
                window.IntelliSEApi.invalidateCsrfToken();
                return storeProfile(user);
            } catch (error) {
                if (error.status === 401) {
                    error.code = "invalid-credentials";
                    error.message = "Invalid email or password. Please try again.";
                }
                throw error;
            }
        },
        async getCurrentUser() {
            return storeProfile(await window.IntelliSEApi.request("/api/auth/me", { timeoutMs: 12_000 }));
        },
        async logout() {
            await window.IntelliSEApi.request("/api/auth/logout", { method: "POST" });
            window.IntelliSEApi.invalidateCsrfToken();
            this.clearProfile();
        },
        clearProfile() {
            sessionStorage.removeItem(profileKey);
            sessionStorage.removeItem("intelliSEProfileReloaded");
            service.currentUser = null;
            window.IntelliSE.currentUser = null;
        },
        storeProfile
    };

    window.IntelliSEAuth = service;
    window.IntelliSE = service;

    let logoutPending = false;
    document.addEventListener("click", async event => {
        const button = event.target.closest("[data-logout]");
        if (!button || logoutPending) return;
        event.preventDefault();
        logoutPending = true;
        const buttons = [...document.querySelectorAll("[data-logout]")];
        buttons.forEach(item => { item.disabled = true; });
        try {
            await service.logout();
            location.replace(window.IntelliSERoutes.login);
        } catch {
            logoutPending = false;
            buttons.forEach(item => { item.disabled = false; });
            window.IntelliSEFeedback?.showToast(
                "Unable to log out right now. Please try again.", "error"
            );
        }
    });
})();
