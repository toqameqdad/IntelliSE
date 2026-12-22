window.IntelliSERequireAdmin().then(async admin => {
    if (!admin) return;

    const $ = id => document.getElementById(id);
    const loading = $("adminDetailsLoading");
    const content = $("adminDetailsContent");
    const error = $("adminErrorMessage");
    const params = new URLSearchParams(location.search);
    const userId = params.get("userId");
    const numericUserId = Number(userId);

    function showError(message) {
        error.textContent = message;
        error.hidden = false;
    }

    if (admin.role !== "Admin") {
        $("adminAccessDenied").hidden = false;
        loading.hidden = true;
        return;
    }

    if (!userId || !/^\d+$/.test(userId) || !Number.isSafeInteger(numericUserId) || numericUserId < 1) {
        showError("A valid user ID was not provided. Return to the users list and select a user.");
        loading.hidden = true;
        return;
    }

    try {
        const user = await window.IntelliSEApi.request(`/api/admin/users/${encodeURIComponent(numericUserId)}`);
        if (!user || Number(user.id) !== numericUserId) {
            showError("User not found.");
            return;
        }

        $("detailFullName").textContent = user.fullName || "Not available";
        $("detailEmail").textContent = user.email || "Not available";
        $("detailRole").textContent = user.role || "User";
        $("detailRoleSelect").value = user.role || "User";
        $("detailCreatedAt").textContent = user.createdAtUtc
            ? new Date(user.createdAtUtc).toLocaleDateString("en-GB")
            : "Not available";
        $("detailProjectCount").textContent = String(user.projectCount ?? 0);
        content.hidden = false;
    } catch (requestError) {
        if (requestError.status === 401) {
            window.IntelliSE.clearProfile();
            location.replace(window.IntelliSERoutes.login);
        } else if (requestError.status === 403) {
            $("adminAccessDenied").hidden = false;
        } else if (requestError.status === 404) {
            showError("User not found.");
        } else if (requestError.status >= 500 || !requestError.status) {
            showError("Unable to load user details because of a server error. Please try again.");
        } else {
            showError(requestError.message || "Unable to load user details. Please try again.");
        }
    } finally {
        loading.hidden = true;
    }
});
