import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { setImmediate as yieldEventLoop } from "node:timers/promises";

const html = readFileSync(new URL("../pages/workspace/workspace.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../pages/workspace/workspace.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../pages/workspace/workspace.css", import.meta.url), "utf8");

async function runWorkspaceContext(contextPromise, search = "") {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { hidden: false, textContent: "", listeners: {}, addEventListener(name, callback) { this.listeners[name] = callback; } });
    return elements.get(id);
  };
  const window = { IntelliSEProjectContextReady: contextPromise, location: { search, reload() {} }, setTimeout, clearTimeout };
  const document = { getElementById: get };
  runInNewContext(script, { window, document, URLSearchParams, console: { error() {}, warn() {} }, Promise, setTimeout, clearTimeout });
  await new Promise(resolve => setImmediate(resolve));
  return { elements, window };
}

async function runWorkspaceWithProject() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { hidden: false, textContent: "", href: "", listeners: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener(name, callback) { this.listeners[name] = callback; }, replaceChildren() {} });
    return elements.get(id);
  };
  const selected = { id: 42, projectName: "Approved project", projectDescription: "Existing project" };
  const storage = new Map([["selectedIntelliSEProject", JSON.stringify(selected)]]);
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  const window = {
    IntelliSEProjectContextReady: Promise.resolve(selected),
    IntelliSERoutes: { dashboard: "/dashboard", login: "/login", requirements: "/requirements", srs: "/srs", diagrams: "/diagrams", methodology: "/methodology", sdlc: "/sdlc", projectUrl: (page, id) => `${page}?projectId=${id}` },
    IntelliSEApi: { request: async endpoint => endpoint.endsWith("/requirements") ? { requirements: [], latestApprovedVersion: null } : endpoint.endsWith("/srs") ? { isApproved: false } : null },
    location: { pathname: "/pages/workspace/workspace.html", search: "?projectId=42", hash: "", href: "http://localhost/pages/workspace/workspace.html?projectId=42", reload() {} },
    history: { pushState() {} },
    setTimeout, clearTimeout, addEventListener() {}
  };
  const document = { getElementById: get, querySelectorAll: () => [] };
  runInNewContext(script, { window, document, localStorage, projects: [selected], currentUserEmail: "owner@example.test", getStoredData: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }, URLSearchParams, AbortController, Promise, Map, setTimeout, clearTimeout, console: { error() {}, warn() {} } });
  await yieldEventLoop();
  await yieldEventLoop();
  return { elements, storage };
}

async function runWorkspaceWithApprovedProject() {
  const elements = new Map();
  const makeNode = tagName => ({ tagName, hidden: false, textContent: "", innerHTML: "", href: "", className: "", disabled: false, children: [], listeners: {}, attributes: {}, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener(name, callback) { this.listeners[name] = callback; }, setAttribute(name, value) { this.attributes[name] = String(value); }, removeAttribute(name) { delete this.attributes[name]; }, appendChild(child) { this.children.push(child); return child; }, append(...children) { children.forEach(child => this.appendChild(child)); }, replaceChildren(...children) { this.children = children; }, getBoundingClientRect() { return { top: 100, bottom: 130 }; } });
  const nav = ["requirements", "srs", "architecture", "context", "useCase", "activity", "object", "methodology", "sdlc"].map(output => { const button = makeNode("button"); button.dataset.output = output; return button; });
  const get = id => {
    if (!elements.has(id)) elements.set(id, makeNode("div"));
    return elements.get(id);
  };
  const requirements = [{ id: 9, requirementCode: "FR-009", type: "Functional", description: "Preserve the approved requirement", priority: "High", source: "Project brief", rationale: "Required" }];
  const srsContent = "# Approved SRS\n\n- **Document status:** Draft\n\nApproved version content.";
  const diagrams = ["context", "useCase", "activity", "object"].map(type => ({ type, data: { nodes: [{ id: `${type}-node`, type: type === "context" ? "system" : type === "useCase" ? "useCase" : type === "activity" ? "action" : "object", label: type, x: 20, y: 30, attributes: [] }], edges: [] }, approvedAt: "2026-01-02T03:04:00Z" }));
  const dependencies = { requirements, approvedRequirements: requirements, srsContent, diagrams };
  const methodology = { selectedMethodology: "Scrum", recommendedMethodology: "Scrum", rationale: "Suitable for iterative delivery.", compatibility: { status: "compatible", message: "Compatible with this project." } };
  const plan = { methodology: "Scrum", totalDurationWeeks: 1, phases: [{ name: "Delivery", estimatedDurationWeeks: 1, objectives: ["Complete"], activities: ["Build"], deliverables: ["Release"] }] };
  const methodologyApproval = { data: methodology, dependencies, version: 1, approvedAt: "2026-01-02T03:04:00Z" };
  const sdlcApproval = { data: plan, dependencies: methodologyApproval, version: 1, approvedAt: "2026-01-02T03:04:00Z" };
  const selected = { id: 42, projectName: "Approved project", projectDescription: "Existing project" };
  const architectureContent = "# Architecture Overview\n\nA readable paragraph with **bold** emphasis and a very-long-unbroken-identifier-that-should-wrap-within-the-document-viewer.\n\n## Components\n\n1. Client\n2. Services\n\n| Area | Responsibility |\n| --- | --- |\n| API | Project operations |\n\n```js\nconst architecture = true;\n```";
  const values = new Map([["selectedIntelliSEProject", JSON.stringify(selected)], ["requirements_42", JSON.stringify(requirements)], ["approvedRequirements_42", JSON.stringify(requirements)], ["srsDraft_42", JSON.stringify({ content: srsContent, requirements: JSON.stringify(requirements) })], ["approvedSrs_42", JSON.stringify({ content: srsContent, requirements: JSON.stringify(requirements), version: 1, approvedAt: "2026-01-02T03:04:00Z" })], ["approvedArchitecture_42", JSON.stringify({ data: architectureContent, version: 1, approvedAt: "2026-01-02T03:04:00Z" })], ["methodologyDraft_42", JSON.stringify({ data: methodology, dependencies })], ["approvedMethodology_42", JSON.stringify(methodologyApproval)], ["sdlcDraft_42", JSON.stringify(sdlcApproval)], ["approvedSdlc_42", JSON.stringify(sdlcApproval)]]);
  for (const diagram of diagrams) {
    values.set(`diagramDraft_42_${diagram.type}`, JSON.stringify({ srsContent, data: diagram.data }));
    values.set(`approvedDiagram_42_${diagram.type}`, JSON.stringify({ srsContent, data: diagram.data, version: 1, approvedAt: diagram.approvedAt }));
  }
  const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
  const window = {
    IntelliSEProjectContextReady: Promise.resolve(selected),
    IntelliSERoutes: { dashboard: "/dashboard", login: "/login", requirements: "/requirements", srs: "/srs", diagrams: "/diagrams", methodology: "/methodology", sdlc: "/sdlc", projectUrl: (page, id) => `${page}?projectId=${id}` },
    IntelliSEApi: { baseUrl: "http://localhost:5211", request: async endpoint => endpoint.endsWith("/requirements/versions/1") ? { versionNumber: 1, approvedAtUtc: "2026-01-02T03:04:00Z", requirements } : endpoint.endsWith("/requirements") ? { requirements, latestApprovedVersion: 1 } : endpoint.endsWith("/srs/versions/1") ? { versionNumber: 1, content: srsContent, approvedAtUtc: "2026-01-02T03:04:00Z", requirementsVersionNumber: 1 } : endpoint.endsWith("/srs") ? { isApproved: true, latestApprovedVersion: 1, draft: { content: srsContent, updatedAtUtc: "2026-01-02T03:04:00Z" } } : endpoint.endsWith("/architecture") ? { isApproved: true, approvedArchitecture: { content: architectureContent, versionNumber: 1, approvedAtUtc: "2026-01-02T03:04:00Z" }, srsVersionNumber: 1 } : null },
    location: { pathname: "/pages/workspace/workspace.html", search: "?projectId=42", hash: "", href: "http://localhost/pages/workspace/workspace.html?projectId=42", reload() {} },
    history: { pushState() {} }, setTimeout, clearTimeout, addEventListener() {}
  };
  const document = { getElementById: get, querySelectorAll: selector => selector === ".workspace-nav-item" ? nav : [], createElement: makeNode, createElementNS: (_namespace, tag) => makeNode(tag), createTextNode: text => ({ textContent: text }) };
  const context = { window, document, localStorage, projects: [selected], currentUserEmail: "owner@example.test", getStoredData: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }, URLSearchParams, AbortController, Promise, Map, setTimeout, clearTimeout, console: { error() {}, warn() {} }, Intl, Date, JSON };
  for (const file of ["frontend/shared/utils/diagram-layout.js", "frontend/shared/utils/diagram-zoom.js", "frontend/shared/components/diagram-viewer.js", "frontend/shared/utils/markdown.js"]) runInNewContext(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"), context);
  runInNewContext(script, context);
  await yieldEventLoop();
  await yieldEventLoop();
  nav.forEach(button => button.listeners.click());
  return { elements, nav };
}

test("Project Outputs exposes loading, locked, and error states instead of leaving the content area blank", () => {
  assert.match(html, /id="workspaceLoadingSection"/);
  assert.match(html, /id="workspaceLockedSection"/);
  assert.match(html, /id="workspaceErrorSection"/);
  assert.match(script, /No project was selected/);
  assert.match(script, /workspaceLockedReason/);
  assert.match(script, /Promise\.race\(\[window\.IntelliSEProjectContextReady, workspaceContextTimeout\]\)/);
  assert.match(script, /workspaceRetryButton/);
  assert.match(html, /id="workspaceRetryButton"/);
  assert.match(script, /setWorkspaceState\("success"\)/);
  assert.match(styles, /\.workspace-page \[hidden\] \{ display: none !important; \}/);
  assert.match(script, /loadAuthoritativeRequirementsAndSrs/);
});

test("missing project context replaces loading with an actionable error", async () => {
  const { elements } = await runWorkspaceContext(Promise.resolve(null));
  assert.equal(elements.get("workspaceLoadingSection").hidden, true);
  assert.equal(elements.get("workspaceErrorSection").hidden, false);
  assert.match(elements.get("workspaceErrorMessage").textContent, /No project was selected/);
});

test("rejected project initialization replaces loading with a retryable error", async () => {
  const { elements } = await runWorkspaceContext(Promise.reject(new Error("network unavailable")), "?projectId=34");
  assert.equal(elements.get("workspaceLoadingSection").hidden, true);
  assert.equal(elements.get("workspaceErrorSection").hidden, false);
  assert.match(elements.get("workspaceErrorMessage").textContent, /could not be verified/i);
  assert.equal(typeof elements.get("workspaceRetryButton").listeners.click, "function");
});

test("valid project context finishes loading into the no-approved-deliverables state", async () => {
  const { elements } = await runWorkspaceWithProject();
  assert.equal(elements.get("workspaceLoadingSection").hidden, true);
  assert.equal(elements.get("workspaceEmptySection").hidden, false);
  assert.equal(elements.get("workspaceErrorSection").hidden, true);
});

test("successful initialization hides loading, shows approved outputs, and switches through every view", async () => {
  const { elements, nav } = await runWorkspaceWithApprovedProject();
  assert.equal(elements.get("workspaceLoadingSection").hidden, true);
  assert.equal(elements.get("workspaceContent").hidden, false);
  assert.equal(elements.get("workspaceApprovedCount").textContent, "9 of 9");
  for (const button of nav) {
    button.listeners.click();
    assert.equal(elements.get("workspaceOutputTitle").textContent.length > 0, true, `${button.dataset.output} title is present`);
    assert.equal(elements.get("workspaceOutputContent").children.length > 0, true, `${button.dataset.output} content rendered`);
  }
  nav.find(button => button.dataset.output === "architecture").listeners.click();
  const architecture = elements.get("workspaceOutputContent").children[0];
  assert.equal(architecture.className, "workspace-document");
  assert.match(architecture.innerHTML, /<h1>Architecture Overview<\/h1>/);
  assert.match(architecture.innerHTML, /<ol>/);
  assert.match(architecture.innerHTML, /markdown-table-scroll/);
  assert.match(architecture.innerHTML, /markdown-code-scroll/);
});

test("the final SDLC navigation carries the project context", () => {
  const sdlc = readFileSync(new URL("../pages/sdlc/sdlc.js", import.meta.url), "utf8");
  assert.match(sdlc, /projectUrl\(\s*window\.IntelliSERoutes\.workspace,\s*projectId\s*\)/);
});

test("approved deliverables render from approved output records and their supported formats", () => {
  assert.match(html, /id="workspaceDeliverablesGrid"/);
  assert.match(script, /outputs\.filter\(output => approvedOutputs\[output\.id\]\)/);
  assert.match(script, /output\.formats\.forEach\(format =>/);
  assert.match(script, /workspaceApprovedCount/);
  assert.doesNotMatch(html, /downloadFullProjectButton/);
  for (const output of ["requirements", "srs", "context", "useCase", "activity", "object", "methodology", "sdlc"]) {
    assert.match(html, new RegExp(`data-output="${output}"`));
  }
  assert.match(script, /openOutput\(initialOutput\)/);
});

test("workspace downloads use the SRS export API and existing diagram exporter", () => {
  assert.match(script, /\/srs\/export\/\$\{format\}/);
  assert.match(script, /exporter\.createPngBlob\(svg\)/);
  assert.match(script, /exporter\.createPdfBlob\(svg\)/);
  assert.match(script, /JSON\.stringify\(approval, null, 2\)/);
});

test("workspace uses the shared safe Markdown and diagram layout and zoom utilities", () => {
  assert.match(html, /shared\/utils\/diagram-layout\.js/);
  assert.match(html, /shared\/utils\/diagram-zoom\.js/);
  assert.match(html, /shared\/components\/diagram-viewer\.js/);
  assert.match(html, /shared\/utils\/markdown\.js/);
  assert.match(script, /IntelliSEDiagramViewer\.create/);
  assert.match(script, /IntelliSEMarkdown\.render/);
  assert.match(script, /function renderArchitecture\(container, data\)/);
  assert.match(script, /workspaceDiagramFullscreenDialog/);
  assert.match(script, /window\.history\.pushState/);
  assert.match(script, /addEventListener\("popstate"/);
});

test("the workspace verifies approved SRS and requirements versions from authenticated APIs", () => {
  assert.match(script, /\/requirements\/versions\/\$\{encodeURIComponent/);
  assert.match(script, /\/srs\/versions\/\$\{encodeURIComponent/);
  assert.match(script, /srsState\?\.isApproved/);
  assert.match(script, /approvedAt: approvedSrs\.approvedAtUtc/);
});

test("Project Outputs layout adapts for narrow screens", () => {
  assert.match(html, /workspace\.css/);
  assert.match(styles, /@media \(max-width: 760px\)/);
  assert.match(styles, /workspace-deliverables-grid/);
  assert.match(styles, /@media \(max-width: 980px\)/);
  assert.match(styles, /@media \(max-width: 520px\)/);
  assert.match(styles, /workspace-layout[\s\S]*grid-template-columns: minmax\(220px, 270px\) minmax\(0, 1fr\)/);
  assert.match(styles, /workspace-document \.markdown-code-scroll[\s\S]*overflow-x: auto/);
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*workspace-sidebar \{ position: static/);
});

test("the local extensionless workspace route redirects with its project query and selected output", () => {
  const shim = readFileSync(new URL("../pages/workspace/workspace/index.html", import.meta.url), "utf8");
  assert.match(shim, /workspace\.html/);
  assert.match(shim, /window\.location\.search/);
  assert.match(shim, /window\.location\.hash/);
});
