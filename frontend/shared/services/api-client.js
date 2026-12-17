(() => {
    const configuredBase = window.INTELLISE_API_BASE_URL;
    const isLocalFrontend = ["localhost", "127.0.0.1"].includes(location.hostname);
    const baseUrl = (configuredBase || (isLocalFrontend
        ? `${location.protocol}//${location.hostname}:5211`
        : location.origin)).replace(/\/$/, "");
    let csrfToken = null;

    class ApiError extends Error {
        constructor({ status = 0, code = "unexpected", validationErrors = null, message }) {
            super(message);
            this.name = "ApiError";
            this.status = status;
            this.code = code;
            this.validationErrors = validationErrors;
        }
    }

    function safeMessage(status) {
        if (status === 429) return "The service is temporarily busy. Please try again later.";
        if (status === 503 || status === 502 || status === 504) return "IntelliSE is temporarily unavailable. Please try again later.";
        if (status >= 500) return "IntelliSE couldn't complete the request. Please try again later.";
        if (status === 400) return "Please review the information you entered.";
        return "The request could not be completed. Please try again.";
    }

    async function getCsrfToken() {
        if (csrfToken) return csrfToken;
        let response;
        try {
            response = await fetch(`${baseUrl}/api/auth/csrf`, {
                credentials: "include",
                headers: { Accept: "application/json" }
            });
        } catch {
            throw new ApiError({ code: "network", message: "Unable to connect to IntelliSE. Check that the backend is running." });
        }

        if (!response.ok) {
            throw new ApiError({ status: response.status, code: "csrf", message: safeMessage(response.status) });
        }

        const result = await response.json().catch(() => null);
        if (!result?.requestToken) {
            throw new ApiError({ code: "csrf", message: "Unable to start a secure session. Please try again." });
        }
        csrfToken = result.requestToken;
        return csrfToken;
    }

    async function request(path, options = {}) {
        const method = (options.method || "GET").toUpperCase();
        const headers = new Headers(options.headers || {});
        headers.set("Accept", "application/json");
        if (options.body !== undefined) headers.set("Content-Type", "application/json");

        if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
            headers.set("X-CSRF-TOKEN", await getCsrfToken());
        }

        let response;
        try {
            response = await fetch(`${baseUrl}${path}`, {
                ...options,
                method,
                headers,
                credentials: "include"
            });
        } catch {
            throw new ApiError({ code: "network", message: "Unable to connect to IntelliSE. Check that the backend is running." });
        }

        const data = response.status === 204
            ? null
            : await response.json().catch(() => null);

        if (!response.ok) {
            const validationErrors = data?.errors && typeof data.errors === "object"
                ? data.errors
                : null;
            throw new ApiError({
                status: response.status,
                code: response.status === 401 ? "unauthorized" : response.status === 409 ? "conflict" : response.status === 429 ? "service-busy" : "unexpected",
                validationErrors,
                message: (response.status === 400 || response.status === 409) && typeof data?.message === "string"
                    ? data.message.slice(0, 300)
                    : typeof data?.title === "string" && response.status >= 500 && response.status < 600
                        ? data.title.slice(0, 180)
                        : safeMessage(response.status)
            });
        }
        return data;
    }

    window.IntelliSEApi = {
        baseUrl,
        request,
        getCsrfToken,
        invalidateCsrfToken() {
            csrfToken = null;
        },
        ApiError
    };
})();
