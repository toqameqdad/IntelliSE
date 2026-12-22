const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const proxyPath = path.join(root, "frontend/functions/api/[[path]].js");

function loadProxy(fetch) {
    const source = fs.readFileSync(proxyPath, "utf8")
        .replace("export async function onRequest", "async function onRequest");
    const context = { fetch, URL, Request, Response };
    vm.runInNewContext(`${source}\nglobalThis.proxyRequest = onRequest;`, context);
    return context.proxyRequest;
}

test("Pages API proxy forwards paths, query, method, headers, cookies, and body to the production backend", async () => {
    let forwarded;
    const proxy = loadProxy(async request => {
        forwarded = request;
        return new Response("ok", {
            status: 200,
            headers: { "Set-Cookie": "IntelliSE.Auth=test-token; HttpOnly; Secure; SameSite=Strict; Path=/" }
        });
    });
    const request = new Request("https://intellise.pages.dev/api/projects/12?include=members", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: "IntelliSE.Csrf=csrf-cookie",
            "X-CSRF-TOKEN": "request-token"
        },
        body: JSON.stringify({ name: "Project" })
    });

    const response = await proxy({ request });

    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Strict/);
    assert.equal(forwarded.url, "https://intellise-api.runasp.net/api/projects/12?include=members");
    assert.equal(forwarded.method, "POST");
    assert.equal(forwarded.headers.get("cookie"), "IntelliSE.Csrf=csrf-cookie");
    assert.equal(forwarded.headers.get("x-csrf-token"), "request-token");
    assert.equal(await forwarded.text(), JSON.stringify({ name: "Project" }));
});

test("Pages API proxy keeps the upstream origin fixed for attacker-controlled paths", async () => {
    const forwardedUrls = [];
    const proxy = loadProxy(async request => {
        forwardedUrls.push(request.url);
        return new Response(null, { status: 204 });
    });
    await proxy({ request: new Request("https://intellise.pages.dev/api/auth/me") });
    await proxy({ request: new Request("https://intellise.pages.dev//attacker.example/path") });

    assert.equal(forwardedUrls[0], "https://intellise-api.runasp.net/api/auth/me");
    assert.equal(new URL(forwardedUrls[0]).origin, "https://intellise-api.runasp.net");
    assert.equal(new URL(forwardedUrls[1]).origin, "https://intellise-api.runasp.net");
});
