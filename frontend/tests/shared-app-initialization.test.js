const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const routesSource = fs.readFileSync(path.join(root, "frontend/shared/utils/routes.js"), "utf8");
const appSource = fs.readFileSync(path.join(root, "frontend/shared/app.js"), "utf8");

function runSharedApp(pathname, { search = "?projectId=42", user = { email: "owner@example.test" }, storedProject = null } = {}) {
    const window = {
        location: { pathname, search, href: `https://intellise.test${pathname}${search}`, replace() {} },
        IntelliSEReady: Promise.resolve(user),
        IntelliSE: { currentUser: user },
        addEventListener() {}
    };
    const data = new Map();
    if (storedProject) data.set("selectedIntelliSEProject", JSON.stringify(storedProject));
    const elements = new Map();
    const dashboard = pathname.toLowerCase().includes("dashboard");
    const getElement = id => {
        if (!dashboard || !["projectsList", "projectCount", "metricProjects", "metricCompleted", "metricProgress", "journeyNextStep"].includes(id)) return null;
        if (!elements.has(id)) elements.set(id, {
            innerHTML: "", textContent: "", children: [], style: {},
            appendChild(child) { this.children.push(child); },
            addEventListener() {}
        });
        return elements.get(id);
    };
    const localStorage = {
        getItem(key) { return data.get(key) ?? null; },
        setItem(key, value) { data.set(key, String(value)); },
        removeItem(key) { data.delete(key); }
    };
    const document = {
        body: { classList: { contains() { return true; }, add() {} } },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getElementById(id) { return getElement(id); },
        addEventListener() {},
        createElement() { return { classList: { add() {} }, addEventListener() {}, setAttribute() {}, appendChild() {}, style: {} }; }
    };
    const requests = [];
    const errors = [];
    window.IntelliSEApi = {
        async request(endpoint) {
            requests.push(endpoint);
            if (endpoint === "/api/projects") return [{ id: 42, name: "Production project", description: "Smoke test" }];
            if (endpoint === "/api/projects/42") return { id: 42, name: "Production project", description: "Smoke test" };
            throw new Error(`Unexpected API request ${endpoint}`);
        }
    };

    const context = {
        window, document, localStorage, location: window.location, URLSearchParams,
        console: { log() {}, warn() {}, error(...args) { errors.push(args); } },
        setTimeout, clearTimeout, Date, Math, JSON
    };
    vm.runInNewContext(routesSource, context, { filename: "routes.js" });
    vm.runInNewContext(appSource, context, { filename: "app.js" });
    return { window, requests, errors };
}

test("the actual shared app initializes workflow projects on clean and .html URLs", async () => {
    const pages = [
        "/pages/requirements/requirements-analysis",
        "/pages/requirements/requirements-analysis.html",
        "/pages/srs/srs",
        "/pages/srs/srs.html",
        "/pages/diagrams/diagrams",
        "/pages/diagrams/diagrams.html",
        "/pages/methodology/methodology",
        "/pages/methodology/methodology.html",
        "/pages/sdlc/sdlc",
        "/pages/sdlc/sdlc.html",
        "/pages/workspace/workspace",
        "/pages/workspace/workspace.html"
    ];
    for (const pathname of pages) {
        const result = runSharedApp(pathname);
        const project = await result.window.IntelliSEProjectContextReady;
        assert.equal(project?.id, 42, `${pathname} should initialize project context`);
        assert.deepEqual(result.requests, ["/api/projects/42"], `${pathname} should request the selected project`);
        assert.deepEqual(result.errors, [], `${pathname} should not log uncaught initialization errors`);
    }
});

test("workspace route recognition is separate from editable workflow routes", () => {
    const window = {};
    vm.runInNewContext(routesSource, { window });
    for (const path of ["/pages/workspace/workspace", "/pages/workspace/workspace.html"]) {
        assert.equal(window.IntelliSERoutes.isWorkspacePage(path), true, path);
        assert.equal(window.IntelliSERoutes.isWorkflowPage(path), false, path);
    }
});

test("a direct workspace URL without projectId restores the authenticated saved selection", async () => {
    const result = runSharedApp("/pages/workspace/workspace", { search: "", storedProject: { id: 42, projectName: "Previously selected" } });
    const project = await result.window.IntelliSEProjectContextReady;
    assert.equal(project?.id, 42);
    assert.deepEqual(result.requests, ["/api/projects/42"]);
});

test("the actual shared app loads dashboard projects from the authenticated API", async () => {
    const result = runSharedApp("/pages/dashboard/dashboard.html", { search: "" });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(result.requests, ["/api/projects"]);
    assert.deepEqual(result.errors, []);
});
