const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "../pages/requirements/requirements-analysis.js"), "utf8");

function pageHarness({ initiallyApproved = false, approvalFails = false, approvalUnverified = false } = {}) {
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) elements.set(id, {
            id, value: "", textContent: "", innerHTML: "", hidden: false, disabled: false,
            dataset: {}, listeners: {}, attributes: {},
            addEventListener(name, callback) { this.listeners[name] = callback; },
            setAttribute(name, value) { this.attributes[name] = value; },
            reset() {}, showModal() {}, close() {}
        });
        return elements.get(id);
    };
    const requirement = { id: 7, requirementCode: "FR-001", description: "Persist data", type: "Functional", priority: "Must", source: "User", rationale: "Required", status: initiallyApproved ? "Approved" : "Draft", feasibility: "Not Assessed", feasibilityReason: "" };
    const draft = { projectId: 42, projectName: "Test", requirements: [requirement], clarificationRounds: [], requirementsApproved: initiallyApproved, latestApprovedVersion: initiallyApproved ? 3 : null, latestApprovedVersionId: initiallyApproved ? 91 : null };
    let requests = 0;
    const api = { async request(url, options = {}) {
        requests++;
        if (url.endsWith("/approve")) {
            if (approvalFails) throw new Error("Approval failed");
            requirement.status = "Approved";
            return { ...draft, requirementsApproved: !approvalUnverified, latestApprovedVersion: 3, latestApprovedVersionId: 91 };
        }
        if (options.method === "PUT") {
            requirement.description = "Changed draft";
            requirement.status = "Draft";
            return {};
        }
        return draft;
    } };
    const document = {
        getElementById: element,
        querySelectorAll() { return []; },
        addEventListener() {}
    };
    const window = {
        IntelliSEProjectContextReady: Promise.resolve({ id: 42, name: "Test" }),
        IntelliSEApi: api,
        IntelliSEFeedback: { async confirmInline() { return true; }, showToast() {} },
        IntelliSERoutes: { srs: "/pages/srs/srs.html", projectUrl(url, id) { return `${url}?projectId=${id}`; } }
    };
    vm.runInNewContext(source, { window, document, console, Intl, Date, Number, String, JSON });
    return { elements, async ready() { await new Promise(resolve => setImmediate(resolve)); }, get requests() { return requests; }, async approve() { await element("approveRequirementsButton").listeners.click(); }, async edit() {
        const submit = element("requirementForm").listeners.submit;
        element("requirementDescription").value = "Changed draft";
        element("requirementType").value = "Functional";
        element("requirementPriority").value = "Must";
        element("requirementSource").value = "User";
        element("requirementRationale").value = "Required";
        await submit({ preventDefault() {} });
    } };
}

test("successful approval immediately reveals SRS continuation and hides approval action", async () => {
    const page = pageHarness();
    await page.ready();
    await page.approve();
    assert.equal(page.elements.get("continueToSrsButton").hidden, false);
    assert.equal(page.elements.get("approveRequirementsButton").hidden, true);
    assert.equal(page.elements.get("continueToSrsButton").href, "/pages/srs/srs.html?projectId=42&requirementsVersionId=91");
});

test("a failed approval never exposes SRS continuation", async () => {
    const page = pageHarness({ approvalFails: true });
    await page.ready();
    await page.approve();
    assert.equal(page.elements.get("continueToSrsButton").hidden, true);
});

test("a persisted version without successful snapshot verification is not displayed as approved", async () => {
    const page = pageHarness({ approvalUnverified: true });
    await page.ready();
    await page.approve();
    assert.equal(page.elements.get("continueToSrsButton").hidden, true);
    assert.equal(page.elements.get("approveRequirementsButton").hidden, false);
});

test("reload recognizes the persisted approved baseline", async () => {
    const page = pageHarness({ initiallyApproved: true });
    await page.ready();
    assert.equal(page.elements.get("continueToSrsButton").hidden, false);
    assert.equal(page.elements.get("approveRequirementsButton").hidden, true);
});
