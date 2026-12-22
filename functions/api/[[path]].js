const API_ORIGIN = "https://intellise-api.runasp.net";
const UPSTREAM_TIMEOUT_MS = 30_000;

const HOP_BY_HOP_HEADERS = [
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade"
];

function safeError(status, message) {
    return new Response(message, {
        status,
        headers: { "Cache-Control": "private, no-store" }
    });
}

function isSafeRoutePath(routePath) {
    if (!routePath || routePath.startsWith("/") || !/^[A-Za-z0-9._~/-]+$/.test(routePath)) return false;
    return routePath.split("/").every(segment => segment && segment !== "." && segment !== "..");
}

function copyEndToEndHeaders(source) {
    const headers = new Headers(source);
    const connectionTokens = headers.get("connection")
        ?.split(",")
        .map(value => value.trim().toLowerCase())
        .filter(value => /^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(value)) || [];
    for (const name of [...HOP_BY_HOP_HEADERS, ...connectionTokens, "host"])
        headers.delete(name);
    return headers;
}

function getSetCookieValues(headers) {
    if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
    if (typeof headers.getAll === "function") return headers.getAll("Set-Cookie");
    return headers.has("Set-Cookie") ? null : [];
}

function keepTimeoutUntilBodyCompletes(body, controller, timeoutId) {
    if (!body) {
        clearTimeout(timeoutId);
        return null;
    }

    const reader = body.getReader();
    return new ReadableStream({
        async pull(streamController) {
            try {
                const result = await reader.read();
                if (result.done) {
                    clearTimeout(timeoutId);
                    streamController.close();
                } else {
                    streamController.enqueue(result.value);
                }
            } catch {
                clearTimeout(timeoutId);
                streamController.error(new Error("The API response stream failed."));
            }
        },
        async cancel(reason) {
            clearTimeout(timeoutId);
            controller.abort();
            await reader.cancel(reason).catch(() => {});
        }
    });
}

function isApiRedirect(response, upstreamUrl) {
    if (response.status < 300 || response.status > 399) return undefined;
    const location = response.headers.get("Location");
    if (!location) return "";

    let redirectUrl;
    try {
        redirectUrl = new URL(location, upstreamUrl);
    } catch {
        return null;
    }
    if (redirectUrl.origin !== upstreamUrl.origin
        || (redirectUrl.pathname !== "/api" && !redirectUrl.pathname.startsWith("/api/"))) {
        return null;
    }
    return `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`;
}

export async function onRequest(context) {
    const routePath = Array.isArray(context.params.path)
        ? context.params.path.join("/")
        : String(context.params.path || "");
    if (!isSafeRoutePath(routePath)) return safeError(404, "Not Found");

    const incomingUrl = new URL(context.request.url);
    const upstreamUrl = new URL(API_ORIGIN);
    upstreamUrl.pathname = `/api/${routePath}`;
    if (upstreamUrl.origin !== API_ORIGIN
        || (upstreamUrl.pathname !== "/api" && !upstreamUrl.pathname.startsWith("/api/"))) {
        return safeError(404, "Not Found");
    }
    upstreamUrl.search = incomingUrl.search;

    const requestHeaders = copyEndToEndHeaders(context.request.headers);
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, UPSTREAM_TIMEOUT_MS);

    let upstreamResponse;
    try {
        const upstreamRequest = new Request(upstreamUrl, context.request);
        const request = new Request(upstreamRequest, {
            headers: requestHeaders,
            redirect: "manual",
            signal: controller.signal
        });
        upstreamResponse = await fetch(request, { cache: "no-store" });
    } catch {
        clearTimeout(timeoutId);
        return safeError(
            timedOut ? 504 : 502,
            timedOut ? "The API request timed out." : "The API is temporarily unavailable."
        );
    }

    const rewrittenLocation = isApiRedirect(upstreamResponse, upstreamUrl);
    if (rewrittenLocation === null) {
        clearTimeout(timeoutId);
        controller.abort();
        return safeError(502, "The API returned an unsupported redirect.");
    }

    let cookies;
    try {
        cookies = getSetCookieValues(upstreamResponse.headers);
    } catch {
        clearTimeout(timeoutId);
        controller.abort();
        return safeError(502, "The API response could not be safely proxied.");
    }
    if (cookies === null) {
        clearTimeout(timeoutId);
        controller.abort();
        return safeError(502, "The API response could not be safely proxied.");
    }

    const responseHeaders = copyEndToEndHeaders(upstreamResponse.headers);
    responseHeaders.delete("set-cookie");
    responseHeaders.set("Cache-Control", "private, no-store");
    responseHeaders.set("CDN-Cache-Control", "no-store");
    responseHeaders.set("Cloudflare-CDN-Cache-Control", "no-store");
    responseHeaders.delete("expires");
    if (rewrittenLocation) responseHeaders.set("Location", rewrittenLocation);
    for (const cookie of cookies) responseHeaders.append("Set-Cookie", cookie);

    const responseBody = keepTimeoutUntilBodyCompletes(
        upstreamResponse.body,
        controller,
        timeoutId
    );

    return new Response(responseBody, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: responseHeaders
    });
}
