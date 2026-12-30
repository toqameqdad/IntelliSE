const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Architecture page loads shared authentication before shared project context", () => {
    const html = read("pages/architecture/architecture.html");
    const route = html.indexOf("/shared/utils/routes.js");
    const api = html.indexOf("/shared/services/api-client.js");
    const auth = html.indexOf("/shared/services/auth-service.js");
    const guard = html.indexOf("/shared/guards/auth-guard.js");
    const app = html.indexOf("/shared/app.js");
    const page = html.indexOf("/pages/architecture/architecture.js");
    assert.ok(route < api && api < auth && auth < guard && guard < app && app < page);
});

test("Architecture controls start behind project and SRS loading state with seven workflow stages", () => {
    const html = read("pages/architecture/architecture.html");
    assert.match(html, /STEP 3 OF 7/);
    assert.equal((html.match(/data-stage="[1-7]"/g) || []).length, 7);
    assert.match(html, /id="architectureWorkspace" class="architecture-workspace" hidden/);
    assert.match(html, /id="architectureLoadPanel"/);
    assert.match(html, /id="architectureNoSrs"[^>]*hidden/);
    assert.match(html, /id="architectureGenerate"[^>]*type="button"/);
    const script = read("pages/architecture/architecture.js");
    for (const state of ["Initializing authentication", "Loading project", "Loading approved SRS", "Generating architecture", "Approved SRS required", "Sign-in required", "Project unavailable"]) assert.ok(script.includes(state), `missing state ${state}`);
    assert.match(script, /timeoutMs: 15_000/);
    assert.match(script, /architectureRetry/);
});

class Element {
    constructor(id = "") {
        this.id = id;
        this.hidden = false;
        this.disabled = false;
        this.readOnly = false;
        this.value = "";
        this.textContent = "";
        this.dataset = {};
        this.children = [];
        this.listeners = {};
        this.attributes = {};
        this.open = false;
        this.returnValue = "";
        this.isConnected = true;
        this.showModalCalls = 0;
        this.classList = { add() {}, remove() {}, toggle() {} };
    }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    showModal() { this.showModalCalls += 1; this.open = true; }
    focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
    append(...items) { this.children.push(...items); }
    querySelector(selector) { return this.children.find(child => selector === ".architecture-unsaved" && child.className === "architecture-unsaved") || null; }
    add(item) { this.children.push(item); }
    replaceChildren(...items) { this.children = items; }
    setAttribute(key, value) { this.attributes[key] = value; }
    removeAttribute(key) { delete this.attributes[key]; }
}

async function runArchitectureScript({ authUser, project, projectError, apiResponse }) {
    const elements = new Map();
    const create = id => { if (!elements.has(id)) elements.set(id, new Element(id)); return elements.get(id); };
    const stageLinks = Array.from({ length: 7 }, (_, index) => {
        const item = new Element(`stage-${index + 1}`);
        item.getAttribute = name => name === "href" ? `/pages/stage-${index + 1}.html` : String(index + 1);
        return item;
    });
    const calls = [];
    const document = {
        activeElement: null,
        getElementById: create,
        createElement: () => new Element(),
        createTextNode: text => ({ textContent: text }),
        querySelector: () => null,
        querySelectorAll: () => stageLinks
    };
    for (const element of elements.values()) element.ownerDocument = document;
    const originalGetElementById = document.getElementById;
    document.getElementById = id => { const element = originalGetElementById(id); element.ownerDocument = document; return element; };
    const window = {
        IntelliSEMarkdown: { render: value => `<p>${String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>` },
        IntelliSEApi: { request: async (url, options) => { calls.push({ url, options }); return apiResponse(url, options); } },
        IntelliSERoutes: { srs: "/pages/srs/srs.html", dashboard: "/pages/dashboard/dashboard.html", projectUrl: (page, id) => `${page}?projectId=${id}` },
        IntelliSEReady: Promise.resolve(authUser),
        IntelliSEAuthError: authUser ? null : { status: 503, code: "network", message: "local API unavailable" },
        IntelliSEProjectContextReady: Promise.resolve(project),
        IntelliSEProjectContextError: projectError
    };
    const sandbox = { window, document, Option: function (label, value) { return { text: label, value }; }, location: { reload() {} }, URLSearchParams, Date, setTimeout, clearTimeout, console };
    vm.runInNewContext(read("pages/architecture/architecture.js"), sandbox);
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    return { elements, stageLinks, calls };
}

test("authentication/network failure leaves controls hidden and offers a recoverable message", async () => {
    const result = await runArchitectureScript({ authUser: null, project: null, apiResponse: async () => ({}) });
    assert.equal(result.elements.get("architectureLoadPanel").hidden, false);
    assert.equal(result.elements.get("architectureLoadTitle").textContent, "Authentication initialization failed");
    assert.match(result.elements.get("architectureLoadMessage").textContent, /local API unavailable/);
    assert.equal(result.elements.get("architectureWorkspace").hidden, true);
    assert.equal(result.elements.get("architectureRetry").hidden, false);
    assert.equal(result.calls.length, 0);
});

test("authorized project and approved SRS load the persisted draft and preserve projectId", async () => {
    const content = ["Architecture Overview", "Architecture Style and Justification", "System Components and Responsibilities", "Technology Stack and Justification", "Component Interactions and Communication", "Data Architecture", "Deployment Architecture", "Security and Scalability Considerations", "Key Architecture Decisions and Trade-offs"].map(title => `## ${title}\n\nProject-specific decisions and boundaries for this section.`).join("\n\n");
    const result = await runArchitectureScript({
        authUser: { id: 6 },
        project: { id: 41, projectName: "Existing project", projectDescription: "Existing local project description." },
        apiResponse: async url => url.endsWith("/versions") ? [] : ({ project: { id: 41, name: "Existing project", description: "Existing local project description." }, srsApproved: true, srsVersionNumber: 2, draft: { content, rowVersion: "AA==", updatedAtUtc: "2026-12-29T12:00:00Z" }, isApproved: false, latestApprovedVersion: null })
    });
    assert.equal(result.elements.get("architectureWorkspace").hidden, false);
    assert.equal(result.elements.get("architectureProjectName").textContent, "Existing project");
    assert.equal(result.elements.get("architectureSrsStatus").textContent, "Approved SRS · Version 2");
    assert.equal(result.elements.get("architectureSections").children.length, 9);
    assert.equal(result.elements.get("architectureGenerate").hidden, true);
    assert.equal(result.elements.get("architectureSave").hidden, true);
    assert.equal(result.elements.get("architectureEdit").hidden, false);
    assert.equal(result.elements.get("architectureSections").children[0].children[1].children[0].innerHTML, "<p>Project-specific decisions and boundaries for this section.</p>");
    assert.equal(result.calls[0].url, "/api/projects/41/architecture");
    assert.equal(result.calls[1].url, "/api/projects/41/architecture/versions");
    assert.ok(result.stageLinks.every(link => link.href.endsWith("?projectId=41")));
    assert.equal(result.elements.get("continueToDiagrams").hidden, true);
});

test("approved architecture exposes a project-scoped Continue to System Diagrams action", async () => {
    const result = await runArchitectureScript({
        authUser: { id: 6 },
        project: { id: 11, projectName: "Hospital Management System" },
        apiResponse: async url => url.endsWith("/versions") ? [] : ({ project: { id: 11, name: "Hospital Management System" }, srsApproved: true, srsVersionNumber: 1, draft: { content: "## Architecture Overview\\n\\nApproved project architecture content.", rowVersion: "AA==" }, approvedArchitecture: { content: "## Architecture Overview\\n\\nApproved project architecture content.", versionNumber: 1 }, isApproved: true, latestApprovedVersion: 1 })
    });
    assert.equal(result.elements.get("continueToDiagrams").hidden, false);
    assert.equal(result.elements.get("continueToDiagrams").href, "/pages/diagrams/diagrams.html?projectId=11");
});

test("the approved continuation appears once in the top toolbar after Regenerate", () => {
    const html = read("pages/architecture/architecture.html");
    const toolbar = html.slice(html.indexOf("<div class=\"architecture-toolbar\">"), html.indexOf("</div>", html.indexOf("<div class=\"architecture-toolbar\">")));
    assert.match(toolbar, /id="architectureRegenerate"/);
    assert.match(toolbar, /id="continueToDiagrams"/);
    assert.ok(toolbar.indexOf("id=\"architectureRegenerate\"") < toolbar.indexOf("id=\"continueToDiagrams\""));
    assert.equal((html.match(/id="continueToDiagrams"/g) || []).length, 1);
    assert.match(read("pages/architecture/architecture.css"), /@media\(max-width:420px\)\{\.architecture-toolbar\{display:flex;flex-direction:column/);
});

test("architecture defaults to formatted view and supports edit, view, and cancel without losing section content", async () => {
    const titles = ["Architecture Overview", "Architecture Style and Justification", "System Components and Responsibilities", "Technology Stack and Justification", "Component Interactions and Communication", "Data Architecture", "Deployment Architecture", "Security and Scalability Considerations", "Key Architecture Decisions and Trade-offs"];
    const content = titles.map((title, index) => `## ${title}\n\n${index + 1}. Original detail for ${title}.\n\n| Field | Value |\n| --- | --- |\n| Source | Generated |`).join("\n\n");
    const result = await runArchitectureScript({
        authUser: { id: 6 }, project: { id: 41, projectName: "Existing project" },
        apiResponse: async (url, options) => url.endsWith("/versions") ? [] : url.endsWith("/draft") ? ({ content: JSON.parse(options.body).content, rowVersion: "AQ==", updatedAtUtc: "2026-12-30T12:00:00Z" }) : ({ project: { id: 41, name: "Existing project" }, srsApproved: true, srsVersionNumber: 2, draft: { content, rowVersion: "AA==" }, isApproved: false })
    });
    const controls = result.elements;
    assert.equal(controls.get("architectureSections").children.length, 9);
    assert.equal(controls.get("architectureEdit").hidden, false);
    assert.equal(controls.get("architectureSave").hidden, true);
    assert.match(controls.get("architectureSections").children[0].children[1].children[0].innerHTML, /<p>1\. Original detail/);
    controls.get("architectureEdit").listeners.click();
    assert.equal(controls.get("architectureSave").hidden, false);
    const editor = controls.get("architectureSections").children[0].children[1].children[0];
    editor.value = "Temporary edit that will be canceled";
    editor.listeners.input();
    assert.equal(controls.get("architectureSave").disabled, false);
    controls.get("architectureCancel").listeners.click();
    assert.match(controls.get("architectureSections").children[0].children[1].children[0].innerHTML, /Original detail for Architecture Overview/);
    controls.get("architectureEdit").listeners.click();
    const secondEditor = controls.get("architectureSections").children[0].children[1].children[0];
    secondEditor.value = "Unsaved but retained";
    secondEditor.listeners.input();
    controls.get("architectureView").listeners.click();
    assert.match(controls.get("architectureMessage").textContent, /Unsaved changes are still on this page/);
    assert.match(controls.get("architectureSections").children[0].children[1].children[0].innerHTML, /Unsaved but retained/);
    assert.equal(controls.get("architectureSections").children.length, 9);
    controls.get("architectureEdit").listeners.click();
    await controls.get("architectureSave").listeners.click();
    assert.equal(result.calls.filter(call => call.url.endsWith("/draft")).length, 1);
    controls.get("architectureSections").children[0].children[1].children[0].value = "Change after save";
    controls.get("architectureSections").children[0].children[1].children[0].listeners.input();
    controls.get("architectureCancel").listeners.click();
    assert.match(controls.get("architectureSections").children[0].children[1].children[0].innerHTML, /Unsaved but retained/);
});

test("approval confirmation is an accessible, viewport-centered responsive modal with focus restoration", async () => {
    const titles = ["Architecture Overview", "Architecture Style and Justification", "System Components and Responsibilities", "Technology Stack and Justification", "Component Interactions and Communication", "Data Architecture", "Deployment Architecture", "Security and Scalability Considerations", "Key Architecture Decisions and Trade-offs"];
    const content = titles.map(title => `## ${title}\n\nMeaningful project detail for ${title} approval.`).join("\n\n");
    const result = await runArchitectureScript({
        authUser: { id: 6 }, project: { id: 41, projectName: "Existing project" },
        apiResponse: async url => url.endsWith("/versions") ? [] : ({ project: { id: 41, name: "Existing project" }, srsApproved: true, srsVersionNumber: 2, draft: { content, rowVersion: "AA==" }, isApproved: false })
    });
    const html = read("pages/architecture/architecture.html");
    const css = read("pages/architecture/architecture.css");
    const script = read("pages/architecture/architecture.js");
    assert.match(html, /<dialog id="architectureConfirmDialog"[^>]*aria-labelledby="architectureDialogTitle"[^>]*aria-describedby="architectureDialogCopy"/);
    assert.match(html, /value="cancel" autofocus/);
    assert.match(html, /<form class="architecture-dialog-panel" method="dialog">/);
    assert.match(css, /\.architecture-dialog\{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center/);
    assert.match(css, /\.architecture-dialog-panel\{[^}]*width:min\(480px,100%\)[^}]*max-height:calc\(100dvh - 32px\)[^}]*overflow-y:auto/);
    assert.match(css, /@media\(max-width:520px\)\{\.architecture-dialog-panel/);
    assert.match(script, /trigger\.focus\?\.\(\)/);
    assert.match(script, /state\.confirming/);
    const trigger = result.elements.get("architectureApprove");
    trigger.focus();
    const pending = trigger.listeners.click();
    const dialog = result.elements.get("architectureConfirmDialog");
    assert.equal(dialog.open, true);
    await trigger.listeners.click();
    assert.equal(dialog.showModalCalls, 1);
    assert.equal(result.elements.get("architectureDialogCancel").ownerDocument.activeElement, result.elements.get("architectureDialogCancel"));
    dialog.returnValue = "cancel";
    dialog.listeners.close();
    assert.equal(await pending, undefined);
    assert.equal(result.elements.get("architectureConfirmDialog").ownerDocument.activeElement, trigger);
    assert.equal(result.calls.some(call => call.url.endsWith("/approve")), false);
});

test("unavailable or unauthorized project errors remain explicit and do not show editing controls", async () => {
    const result = await runArchitectureScript({
        authUser: { id: 6 }, project: null,
        projectError: { status: 404, message: "not found" },
        apiResponse: async () => ({})
    });
    assert.equal(result.elements.get("architectureLoadTitle").textContent, "Project unavailable");
    assert.match(result.elements.get("architectureLoadMessage").textContent, /not found or is not available/);
    assert.equal(result.elements.get("architectureWorkspace").hidden, true);
    assert.equal(result.calls.length, 0);
});

test("a missing approved SRS shows the gate and keeps generation and editing unavailable", async () => {
    const result = await runArchitectureScript({
        authUser: { id: 6 }, project: { id: 52, projectName: "Requirements draft" },
        apiResponse: async url => url.endsWith("/versions") ? [] : ({ project: { id: 52, name: "Requirements draft" }, srsApproved: false, draft: null, isApproved: false })
    });
    assert.equal(result.elements.get("architectureNoSrs").hidden, false);
    assert.equal(result.elements.get("architectureGenerate").hidden, true);
    assert.equal(result.elements.get("architectureDocument").hidden, true);
    assert.equal(result.elements.get("architectureSrsLink").href, "/pages/srs/srs.html?projectId=52");
});

test("project load timeout leaves an actionable retry state", async () => {
    const result = await runArchitectureScript({
        authUser: { id: 6 }, project: null,
        projectError: { code: "timeout", message: "Project loading timed out." },
        apiResponse: async () => ({})
    });
    assert.equal(result.elements.get("architectureLoadTitle").textContent, "Project loading timed out");
    assert.equal(result.elements.get("architectureRetry").hidden, false);
    assert.equal(result.elements.get("architectureWorkspace").hidden, true);
});
