const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const clientPath = path.join(root, "frontend/shared/services/api-client.js");

function resolveBaseUrl(location, configuredBase) {
    const source = fs.readFileSync(clientPath, "utf8");
    const window = { INTELLISE_API_BASE_URL: configuredBase };
    vm.runInNewContext(source, { window, location, fetch: async () => {}, Headers });
    return window.IntelliSEApi.baseUrl;
}

test("local frontend keeps its same-host ASP.NET development API URL", () => {
    assert.equal(resolveBaseUrl({ hostname: "localhost", protocol: "http:", origin: "http://localhost:5500" }), "http://localhost:5211");
    assert.equal(resolveBaseUrl({ hostname: "127.0.0.1", protocol: "https:", origin: "https://127.0.0.1:5500" }), "https://127.0.0.1:5211");
});

test("production browser requests remain on Pages so cookies are first-party", () => {
    const baseUrl = resolveBaseUrl({ hostname: "intellise.pages.dev", protocol: "https:", origin: "https://intellise.pages.dev" });

    assert.equal(baseUrl, "https://intellise.pages.dev");
    assert.doesNotMatch(baseUrl, /localhost|runasp\.net|onrender\.com/);
});

test("explicit API base URL override remains available for configured environments", () => {
    assert.equal(resolveBaseUrl({ hostname: "intellise.pages.dev", protocol: "https:", origin: "https://intellise.pages.dev" }, "https://api.example.test/"), "https://api.example.test");
});
