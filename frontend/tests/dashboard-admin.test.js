const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");

function loadRoutes() {
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(root, "frontend/shared/utils/routes.js"), "utf8"), { window });
    return window.IntelliSERoutes;
}

test("project navigation retains the requested ID and rejects invalid IDs", async () => {
    const routes = loadRoutes();
    assert.equal(routes.projectUrl(routes.requirements, 17), "/pages/requirements/requirements-analysis.html?projectId=17");
    assert.equal(routes.projectUrl(routes.workspace, 29), "/pages/workspace/workspace.html?projectId=29");
    assert.throws(() => routes.projectUrl(routes.requirements, "abc"), /valid project ID/);
    assert.throws(() => routes.projectUrl(routes.requirements, 0), /valid project ID/);

    const requests = [];
    const api = { request: async path => { requests.push(path); return { id: 29, name: "Second Project" }; } };
    const project = await routes.loadProject("29", api);
    assert.equal(project.id, 29);
    assert.deepEqual(requests, ["/api/projects/29"]);
    assert.throws(() => routes.loadProject("bad", api), /valid project ID/);
    await assert.rejects(routes.loadProject(5, { request: async () => { throw Object.assign(new Error("Forbidden"), { status: 404 }); } }), /Forbidden/);
});

test("workflow initialization recognizes Cloudflare clean URLs and loads the requested project", async () => {
    const routes = loadRoutes();
    for (const path of [
        "/pages/requirements/requirements-analysis",
        "/pages/requirements/requirements-analysis.html",
        "/pages/srs/srs",
        "/pages/diagrams/diagrams.html",
        "/pages/methodology/methodology",
        "/pages/sdlc/sdlc.html"
    ]) assert.equal(routes.isWorkflowPage(path), true, path);
    assert.equal(routes.isWorkflowPage("/pages/dashboard/dashboard"), false);

    const url = new URL("https://intellise.pages.dev/pages/requirements/requirements-analysis?projectId=42");
    assert.equal(url.searchParams.get("projectId"), "42");
    const calls = [];
    const project = await routes.loadProject(url.searchParams.get("projectId"), {
        request: async endpoint => { calls.push(endpoint); return { id: 42, name: "Production project" }; }
    });
    assert.equal(project.id, 42);
    assert.deepEqual(calls, ["/api/projects/42"]);

    const app = fs.readFileSync(path.join(root, "frontend/shared/app.js"), "utf8");
    assert.match(app, /isWorkflowPage\(window\.location\.pathname\)/);
    assert.match(app, /if \(!isProjectContextPage\) return null/);
    assert.match(app, /isWorkspacePage\(window\.location\.pathname\)/);
});

test("admin user detail URLs retain the database ID and validate it", () => {
    const routes = loadRoutes();
    assert.equal(routes.adminUserDetailsUrl(11), "/pages/admin/admin-user-details.html?userId=11");
    assert.equal(routes.adminUserDetailsUrl("29"), "/pages/admin/admin-user-details.html?userId=29");
    assert.throws(() => routes.adminUserDetailsUrl("user@example.test"), /valid user ID/);
    assert.throws(() => routes.adminUserDetailsUrl(0), /valid user ID/);
});

test("dashboard overview and journey use the same loaded project collection", () => {
    const routes = loadRoutes();
    const projects = [{ id: 1 }, { id: 2 }];
    const stats = routes.dashboardStats(projects, id => id === 2);
    assert.deepEqual({ total: stats.projects, completed: stats.completed, inProgress: stats.inProgress }, {
        total: 2, completed: 1, inProgress: 1
    });
    assert.match(stats.journeyMessage, /Open one of your projects/);

    const emptyStats = routes.dashboardStats([], () => false);
    assert.equal(emptyStats.projects, 0);
    assert.equal(emptyStats.completed, 0);
    assert.equal(emptyStats.inProgress, 0);
    assert.match(emptyStats.journeyMessage, /Create a project/);
});

function createElement() {
    return {
        hidden: false,
        textContent: "",
        className: "",
        value: "",
        rows: [],
        children: [],
        listeners: {},
        addEventListener(name, callback) { this.listeners[name] = callback; },
        replaceChildren() { this.rows = []; this.children = []; },
        insertRow() {
            const row = { cells: [], insertCell() { const cell = { textContent: "", children: [], appendChild(child) { this.children.push(child); } }; this.cells.push(cell); return cell; } };
            this.rows.push(row);
            return row;
        },
        appendChild(child) { this.children.push(child); },
        querySelector(selector) {
            const key = selector === "h3" ? "h3" : "p";
            return this.childrenBySelector[key] || (this.childrenBySelector[key] = { textContent: "" });
        },
        childrenBySelector: {}
    };
}

async function runAdminDashboard(apiResponse) {
    const elements = new Map();
    const get = id => {
        if (!elements.has(id)) {
            const element = createElement();
            if (id === "adminRoleFilter") element.value = "all";
            elements.set(id, element);
        }
        return elements.get(id);
    };
    const window = {
        IntelliSERoutes: loadRoutes(),
        location: { href: "" },
        IntelliSERequireAdmin: async () => ({ role: "Admin" }),
        IntelliSEApi: { request: async path => { assert.equal(path, "/api/admin/users"); return apiResponse; } },
        IntelliSE: { clearProfile() {} }
    };
    const location = { replace(value) { this.replacedWith = value; } };
    const localStorage = { setItem(key, value) { this[key] = value; } };
    const document = { getElementById: get, createElement };
    vm.runInNewContext(fs.readFileSync(path.join(root, "frontend/pages/admin/admin-dashboard.js"), "utf8"), {
        window, document, location, localStorage, URLSearchParams
    });
    await new Promise(resolve => setImmediate(resolve));
    return { elements, location, window, localStorage };
}

test("admin dashboard renders the API response and ignores sensitive fields", async () => {
    const { elements } = await runAdminDashboard([{
        id: 11, fullName: "A User", email: "user@example.test", role: "User",
        status: "Active", projectCount: 2, passwordHash: "must-not-render"
    }]);
    const rows = elements.get("adminUsersTableBody").rows;
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].cells.map(cell => cell.textContent), ["A User", "user@example.test", "", "Active", "2", ""]);
    assert.equal(elements.get("adminUserCount").textContent, "1 Users");
    assert.equal(elements.get("adminEmptyState").hidden, true);
    assert.equal(JSON.stringify(rows).includes("must-not-render"), false);
});

test("admin dashboard handles an empty users response", async () => {
    const { elements } = await runAdminDashboard([]);
    assert.equal(elements.get("adminUsersTableBody").rows.length, 0);
    assert.equal(elements.get("adminUserCount").textContent, "0 Users");
    assert.equal(elements.get("adminEmptyState").hidden, false);
    assert.equal(elements.get("adminEmptyState").querySelector("h3").textContent, "No Registered Users");
});

test("View Details navigates with each listed database user ID", async () => {
    const { elements, window, localStorage } = await runAdminDashboard([
        { id: 11, fullName: "First User", email: "first@example.test" },
        { id: 29, fullName: "Second User", email: "second@example.test" }
    ]);
    const buttons = elements.get("adminUsersTableBody").rows.map(row => row.cells[5].children[0]);
    buttons.forEach((button, index) => {
        button.listeners.click();
        assert.equal(window.location.href, [
            "/pages/admin/admin-user-details.html?userId=11",
            "/pages/admin/admin-user-details.html?userId=29"
        ][index]);
    });
    assert.equal(localStorage.selectedAdminUser, undefined);
});

async function runAdminDetails({ search = "?userId=29", response, error } = {}) {
    const elements = new Map();
    const get = id => {
        if (!elements.has(id)) elements.set(id, createElement());
        return elements.get(id);
    };
    const requests = [];
    const location = { search, replace(value) { this.replacedWith = value; } };
    const window = {
        IntelliSERoutes: loadRoutes(),
        IntelliSERequireAdmin: async () => ({ role: "Admin" }),
        IntelliSEApi: { request: async path => {
            requests.push(path);
            if (error) throw error;
            return response;
        } },
        IntelliSE: { clearProfile() { this.cleared = true; } }
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, "frontend/pages/admin/admin-user-details.js"), "utf8"), {
        window, document: { getElementById: get }, location, URLSearchParams
    });
    await new Promise(resolve => setImmediate(resolve));
    return { elements, requests, location, window };
}

test("details page loads the selected user by ID and renders API fields", async () => {
    const { elements, requests } = await runAdminDetails({
        response: { id: 29, fullName: "Second User", email: "second@example.test", role: "User", createdAtUtc: "2025-01-02T00:00:00Z", projectCount: 3 }
    });
    assert.deepEqual(requests, ["/api/admin/users/29"]);
    assert.equal(elements.get("detailFullName").textContent, "Second User");
    assert.equal(elements.get("detailEmail").textContent, "second@example.test");
    assert.equal(elements.get("detailRole").textContent, "User");
    assert.equal(elements.get("detailProjectCount").textContent, "3");
    assert.equal(elements.get("adminDetailsContent").hidden, false);
    assert.equal(elements.get("adminDetailsLoading").hidden, true);
});

test("details page distinguishes missing, forbidden, unauthorized, and server errors", async () => {
    const notFound = await runAdminDetails({ error: Object.assign(new Error("not found"), { status: 404 }) });
    assert.equal(notFound.elements.get("adminErrorMessage").textContent, "User not found.");

    const forbidden = await runAdminDetails({ error: Object.assign(new Error("forbidden"), { status: 403 }) });
    assert.equal(forbidden.elements.get("adminAccessDenied").hidden, false);

    const unauthorized = await runAdminDetails({ error: Object.assign(new Error("unauthorized"), { status: 401 }) });
    assert.equal(unauthorized.location.replacedWith, "/pages/auth/login.html");
    assert.equal(unauthorized.window.IntelliSE.cleared, true);

    const serverError = await runAdminDetails({ error: Object.assign(new Error("server"), { status: 500 }) });
    assert.match(serverError.elements.get("adminErrorMessage").textContent, /server error/);
});

test("details page reports an invalid or missing query ID without making a request", async () => {
    const { elements, requests } = await runAdminDetails({ search: "?userId=nope" });
    assert.deepEqual(requests, []);
    assert.match(elements.get("adminErrorMessage").textContent, /valid user ID/);
});

test("details page back link returns to the Registered Users page", () => {
    const html = fs.readFileSync(path.join(root, "frontend/pages/admin/admin-user-details.html"), "utf8");
    assert.match(html, /<a href="\/pages\/admin\/admin-dashboard\.html" class="admin-back-link">/);
});

test("admin pages load versioned navigation scripts and no legacy detail handler", () => {
    const dashboardHtml = fs.readFileSync(path.join(root, "frontend/pages/admin/admin-dashboard.html"), "utf8");
    const detailsHtml = fs.readFileSync(path.join(root, "frontend/pages/admin/admin-user-details.html"), "utf8");
    const dashboardScript = fs.readFileSync(path.join(root, "frontend/pages/admin/admin-dashboard.js"), "utf8");
    const sharedAppScript = fs.readFileSync(path.join(root, "frontend/shared/app.js"), "utf8");

    assert.match(dashboardHtml, /src="\/shared\/utils\/routes\.js\?v=account-deletion-1"/);
    assert.match(dashboardHtml, /src="\/pages\/admin\/admin-dashboard\.js\?v=account-deletion-1"/);
    assert.match(dashboardHtml, /src="\/shared\/app\.js\?v=account-deletion-1"/);
    assert.match(detailsHtml, /src="\/shared\/utils\/routes\.js\?v=admin-user-id-1"/);
    assert.match(detailsHtml, /src="\/pages\/admin\/admin-user-details\.js\?v=admin-user-id-1"/);
    assert.match(detailsHtml, /src="\/shared\/app\.js\?v=admin-user-id-1"/);
    assert.match(dashboardScript, /adminUserDetailsUrl\(user\.id\)/);
    assert.doesNotMatch(dashboardScript, /selectedAdminUser/);
    assert.doesNotMatch(sharedAppScript, /"User Details",\s*window\.IntelliSERoutes\.adminUserDetails/);
});
