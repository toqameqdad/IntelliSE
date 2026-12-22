const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");

function loadApi(fetch) {
    const window = { INTELLISE_API_BASE_URL: "https://api.example.test" };
    vm.runInNewContext(fs.readFileSync(path.join(root, "frontend/shared/services/api-client.js"), "utf8"), {
        window,
        location: { hostname: "app.example.test", protocol: "https:" },
        fetch,
        Headers
    });
    return window.IntelliSEApi;
}

function jsonResponse(data, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test("frontend gets a CSRF token before unsafe requests and sends cookies and header", async () => {
    const calls = [];
    const api = loadApi(async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith("/api/auth/csrf")) return jsonResponse({ requestToken: "request-token" });
        return jsonResponse({ id: 7 });
    });

    const result = await api.request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "user@example.test", password: "test-password" })
    });

    assert.deepEqual(result, { id: 7 });
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/api\/auth\/csrf$/);
    assert.equal(calls[0].options.credentials, "include");
    assert.equal(calls[1].options.credentials, "include");
    assert.equal(calls[1].options.headers.get("X-CSRF-TOKEN"), "request-token");
});

test("safe frontend requests skip CSRF and successful unsafe requests reuse the current token", async () => {
    const calls = [];
    const api = loadApi(async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith("/api/auth/csrf")) return jsonResponse({ requestToken: "cached-token" });
        return jsonResponse({ ok: true });
    });

    await api.request("/api/projects");
    await api.request("/api/projects/1", { method: "DELETE" });
    await api.request("/api/projects/2", { method: "PATCH", body: "{}" });

    assert.equal(calls.filter(call => call.url.endsWith("/api/auth/csrf")).length, 1);
    assert.equal(calls[0].options.credentials, "include");
    assert.equal(calls[2].options.headers.get("X-CSRF-TOKEN"), "cached-token");
    assert.equal(calls[3].options.headers.get("X-CSRF-TOKEN"), "cached-token");
});

test("repeated API requests are sent without client-side rate limiting", async () => {
    const requests = [];
    const api = loadApi(async (url, options) => {
        requests.push({ url, options });
        return jsonResponse({ ok: true });
    });

    for (let i = 0; i < 25; i += 1) {
        await api.request(`/api/projects/${i + 1}`);
    }

    assert.equal(requests.length, 25);
    assert.ok(requests.every(request => request.options.method === "GET"));
});

test("invalid credentials retain the 401 response and safe frontend error", async () => {
    const api = loadApi(async (url) => {
        if (url.endsWith("/api/auth/csrf")) return jsonResponse({ requestToken: "request-token" });
        return jsonResponse({ message: "Invalid email or password." }, 401);
    });

    await assert.rejects(api.request("/api/auth/login", { method: "POST", body: "{}" }), error => {
        assert.equal(error.status, 401);
        assert.equal(error.code, "unauthorized");
        assert.doesNotMatch(error.message, /password|email/i);
        return true;
    });
});
