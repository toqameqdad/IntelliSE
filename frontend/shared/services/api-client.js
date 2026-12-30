(() => {
    const configuredBase = window.INTELLISE_API_BASE_URL;
    const isLocalFrontend = ["localhost", "127.0.0.1"].includes(location.hostname);
    const baseUrl = (configuredBase || (isLocalFrontend
        ? `${location.protocol}//${location.hostname}:5211`
        : location.origin)).replace(/\/$/, "");
    const requestTimeoutMs = 300_000;
    const csrfTimeoutMs = 10_000;
    let csrfToken = null;

    function timeoutSignal(milliseconds) {
        return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(milliseconds)
            : undefined;
    }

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
        if (status === 504) return "AI processing timed out. Please try again.";
        if (status === 503) return "The AI provider is temporarily unavailable. Please try again.";
        if (status === 502) return "The AI provider could not complete this request.";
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
                headers: { Accept: "application/json" },
                signal: timeoutSignal(csrfTimeoutMs)
            });
        } catch (error) {
            if (error?.name === "TimeoutError" || error?.name === "AbortError") {
                throw new ApiError({ code: "timeout", message: "Starting a secure session timed out. Please try again." });
            }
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
        const { timeoutMs: _timeoutMs, ...fetchOptions } = options;
        const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
            ? options.timeoutMs
            : requestTimeoutMs;
        const requestSignal = options.signal || timeoutSignal(timeoutMs);
        const headers = new Headers(options.headers || {});
        headers.set("Accept", "application/json");
        if (options.body !== undefined) headers.set("Content-Type", "application/json");

        if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
            headers.set("X-CSRF-TOKEN", await getCsrfToken());
        }

        let response;
        try {
            response = await fetch(`${baseUrl}${path}`, {
                ...fetchOptions,
                method,
                headers,
                credentials: "include",
                signal: requestSignal
            });
        } catch (error) {
            if (error?.name === "TimeoutError" || error?.name === "AbortError") {
                throw new ApiError({ code: "timeout", message: "The request timed out. Please try again." });
            }
            throw new ApiError({ code: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network", message: error?.name === "TimeoutError" || error?.name === "AbortError" ? "The request timed out. Please retry." : "Unable to connect to IntelliSE. Check that the backend is running." });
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
                code: response.status === 401 ? "unauthorized" : response.status === 409 ? "conflict" : response.status === 429 ? "service-busy" : response.status === 504 ? "ai-timeout" : response.status === 503 ? "ai-unavailable" : response.status === 502 ? "ai-provider-error" : "unexpected",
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
