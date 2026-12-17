using Swashbuckle.AspNetCore.SwaggerUI;

namespace IntelliSE.API.Configuration;

public static class SwaggerCsrfInterceptor
{
    public const string Script = """
 (request) => {
    const method = (request.method || "GET").toUpperCase();
    let target;
    try {
        target = new URL(request.url, window.location.href);
    } catch {
        throw new Error("Unable to determine the API request URL.");
    }

    if (target.origin !== window.location.origin) {
        return request;
    }

    request.credentials = "include";
    if (["GET", "HEAD", "OPTIONS"].includes(method)) {
        return request;
    }

    return fetch(new URL("/api/auth/csrf", target.origin), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" }
    }).then(csrfResponse => {
        if (!csrfResponse.ok) {
            throw new Error(`Unable to obtain a CSRF token (HTTP ${csrfResponse.status}).`);
        }
        return csrfResponse.json();
    }).then(csrfPayload => {
        if (typeof csrfPayload?.requestToken !== "string" || !csrfPayload.requestToken) {
            throw new Error("The CSRF endpoint did not return a request token.");
        }

        const headers = new Headers(request.headers || {});
        headers.set("X-CSRF-TOKEN", csrfPayload.requestToken);
        request.headers = Object.fromEntries(headers.entries());
        return request;
    });
}
""";

    public static void Configure(SwaggerUIOptions options)
    {
        options.UseRequestInterceptor(Script);
    }
}
