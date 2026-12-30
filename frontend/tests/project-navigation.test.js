const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("creating a project starts at Requirements Analysis with its returned project ID", async () => {
    const form = {
        handler: null,
        addEventListener(event, handler) { if (event === "submit") this.handler = handler; },
        querySelector() { return { disabled: false, textContent: "Create Project", dataset: {} }; }
    };
    const elements = new Map([
        ["createProjectForm", form],
        ["projectName", { value: "E-Commerce & Inventory Management System" }],
        ["projectDescription", { value: "Manage products, inventory, orders, and fulfillment across sales channels." }],
        ["formErrorMessage", { textContent: "", style: {} }]
    ]);
    const storage = new Map();
    const requests = [];
    const window = {
        location: { pathname: "/pages/dashboard/create-project.html", search: "", href: "" },
        IntelliSE: { currentUser: { email: "owner@example.test" } },
        IntelliSERoutes: {
            createProject: "/pages/dashboard/create-project.html",
            dashboard: "/pages/dashboard/dashboard.html",
            requirements: "/pages/requirements/requirements-analysis.html",
            isWorkflowPage: () => false,
            isWorkspacePage: () => false,
            projectUrl: (page, id) => `${page}?projectId=${encodeURIComponent(id)}`
        },
        addEventListener() {}
    };
    const document = {
        body: { classList: { contains: () => true, add() {} } },
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: id => elements.get(id) || null,
        addEventListener() {}
    };
    window.IntelliSEApi = { async request(url, options) {
        requests.push({ url, options });
        return { id: 73, name: "E-Commerce & Inventory Management System", description: "Manage products, inventory, orders, and fulfillment across sales channels.", workflowState: "RequirementsDraft" };
    } };
    const localStorage = {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: key => storage.delete(key)
    };
    vm.runInNewContext(read("shared/app.js"), {
        window, document, localStorage, location: window.location, URLSearchParams,
        console: { log() {}, warn() {}, error() {} }, Date, Math, JSON
    }, { filename: "app.js" });

    assert.equal(typeof form.handler, "function");
    await form.handler({ preventDefault() {} });

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "/api/projects");
    assert.equal(requests[0].options.method, "POST");
    assert.equal(window.location.href, "/pages/requirements/requirements-analysis.html?projectId=73");
    assert.equal(JSON.parse(storage.get("selectedIntelliSEProject")).workflowState, "RequirementsDraft");
});

test("project workflow pages use the authenticated URL project context instead of stale selection", () => {
    const requirements = read("pages/requirements/requirements-analysis.js");
    const diagrams = read("pages/diagrams/diagrams.js");
    assert.match(requirements, /const selected = project;\s*const projectId = project\.id/);
    assert.doesNotMatch(requirements, /const selected = \(\(\) => \{ try \{ return JSON\.parse\(localStorage\.getItem\("selectedIntelliSEProject"/);
    assert.match(diagrams, /const selectedProject = project;\s*const projectId = selectedProject \? String\(selectedProject\.id\) : null/);
    assert.match(diagrams, /const projectName = \$\("diagramProjectName"\);[\s\S]*?selectedProject\.projectName \|\| selectedProject\.name/);
    assert.match(diagrams, /await syncApprovedSrs\(\)/);
});

test("direct Requirements navigation after Architecture retains approved version state without stage regression", () => {
    const requirements = read("pages/requirements/requirements-analysis.js");
    const backend = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/RequirementsController.cs"), "utf8");
    assert.match(requirements, /const selected = project;\s*const projectId = project\.id/);
    assert.match(requirements, /requirementsApproved = result\.requirementsApproved === true/);
    assert.match(requirements, /state = result\.workflowState \|\| "RequirementsDraft"/);
    assert.match(backend, /requirementsApproved = latestVersion is not null[^;]*ApprovedRequirementsSnapshot\.IsCurrentForProject/s);
    assert.match(backend, /latestApprovedVersionId = latestVersion\?\.Id/);
});

test("project routes retain the selected database ID and new records start in RequirementsDraft", () => {
    const routes = read("shared/utils/routes.js");
    const projects = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.Application/Services/ProjectService.cs"), "utf8");
    const app = read("shared/app.js");
    assert.match(app, /const page = !requirementsAreApproved \? window\.IntelliSERoutes\.requirements/);
    assert.match(routes, /projectUrl\(page, projectId\)/);
    assert.match(app, /projectPageUrl\(window\.IntelliSERoutes\.requirements, created\.id\)/);
    assert.match(projects, /WorkflowState\s*=\s*"RequirementsDraft"/);
});
