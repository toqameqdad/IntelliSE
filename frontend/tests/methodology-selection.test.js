const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "../pages/methodology/methodology.js"), "utf8");

function approvedDependencies() {
    const content = "approved SRS fixture";
    const requirements = [{ id: 1, requirementCode: "FR-001", description: "Build the product" }];
    const dependencies = {
        requirements,
        approvedRequirements: requirements,
        srsContent: content,
        diagrams: ["context", "useCase", "activity", "object"].map(type => ({
            type,
            data: { type },
            approvedAt: "2026-12-30T00:00:00Z"
        }))
    };
    return new Map([
        ["selectedIntelliSEProject", JSON.stringify({ id: 11 })],
        ["requirements_11", JSON.stringify(requirements)],
        ["approvedRequirements_11", JSON.stringify(requirements)],
        ["srsDraft_11", JSON.stringify({ content })],
        ["approvedSrs_11", JSON.stringify({ content })],
        ...dependencies.diagrams.flatMap(item => [
            [`diagramDraft_11_${item.type}`, JSON.stringify({ srsContent: content, data: item.data })],
            [`approvedDiagram_11_${item.type}`, JSON.stringify({ srsContent: content, data: item.data })]
        ])
    ]);
}

function createPage(storage = approvedDependencies()) {
    const elements = new Map();
    const makeElement = id => {
        if (!elements.has(id)) {
            const classes = new Set();
            elements.set(id, {
                id, value: "", textContent: "", hidden: false, disabled: false, checked: false,
                listeners: {}, children: [],
                classList: {
                    add(name) { classes.add(name); },
                    remove(name) { classes.delete(name); },
                    toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }
                },
                addEventListener(name, handler) { this.listeners[name] = handler; },
                append(...items) { this.children.push(...items); },
                appendChild(item) { this.children.push(item); },
                replaceChildren(...items) { this.children = items; },
                showModal() {}, close() {}, scrollIntoView() {}
            });
        }
        return elements.get(id);
    };
    const radioInputs = ["Agile", "Waterfall", "Spiral", "Hybrid", "Other"].map(value => ({
        value, checked: false, disabled: false, listeners: {},
        addEventListener(name, handler) { this.listeners[name] = handler; }
    }));
    const document = {
        getElementById: makeElement,
        querySelectorAll(selector) { return selector.includes("input[name=\"methodology\"]") ? radioInputs : []; },
        createElement(tagName) { return { tagName, children: [], append(...items) { this.children.push(...items); }, appendChild(item) { this.children.push(item); } }; },
        createTextNode(text) { return { textContent: text }; }
    };
    const localStorage = {
        getItem(key) { return storage.has(key) ? storage.get(key) : null; },
        setItem(key, value) { storage.set(key, String(value)); },
        removeItem(key) { storage.delete(key); }
    };
    const window = {
        IntelliSEProjectContextReady: Promise.resolve({ id: 11, name: "Project 11" }),
        IntelliSEApi: { async request(url) {
            assert.match(url, /\/api\/projects\/11\/methodology\/hybrid\/generate/);
            return {
                hybridJustification: "Use Agile iteration with phase gates and risk reviews.",
                agilePracticesAndActivities: "Backlog refinement and sprint reviews",
                waterfallPracticesAndPhases: "Defined phase entry and exit criteria",
                spiralRiskAnalysisAppropriate: true,
                spiralRiskAnalysisRationale: "Risk review is appropriate for integration uncertainty.",
                phases: [
                    { name: "Discovery", objectives: ["Confirm scope"], deliverables: ["Baseline"], reviewAndApprovalCheckpoints: ["Scope review"] },
                    { name: "Delivery", objectives: ["Build increment"], deliverables: ["Release"], reviewAndApprovalCheckpoints: ["Release review"] }
                ],
                testingAndIntegrationStrategy: "Continuous integration with staged acceptance testing",
                changeManagementStrategy: "Review changes during sprint planning",
                riskIdentificationAndMitigation: "Review risks at each checkpoint"
            };
        } },
        IntelliSEFeedback: { async confirmInline() { return true; } },
        IntelliSERoutes: { login: "/login", dashboard: "/dashboard", sdlc: "/pages/sdlc/sdlc.html", projectUrl(url, id) { return `${url}?projectId=${id}`; } },
        location: { href: "" }
    };
    const context = {
        window, document, localStorage, projects: [{ id: 11, name: "Project 11", description: "Project with changing requirements" }],
        currentUserEmail: "tester@example.test",
        getStoredData(key, fallback) { const value = localStorage.getItem(key); try { return value === null ? fallback : JSON.parse(value); } catch { return fallback; } },
        setTimeout(callback) { queueMicrotask(callback); return 1; }, clearTimeout() {}, console, Date, JSON, Promise, Math, String, Boolean, Array, Number, RegExp
    };
    vm.runInNewContext(source, context);
    return {
        elements, radioInputs, storage, window,
        async ready() { await new Promise(resolve => setImmediate(resolve)); },
        async recommend() { await makeElement("generateMethodologyButton").listeners.click(); await new Promise(resolve => setImmediate(resolve)); },
        async select(methodology) {
            const radio = radioInputs.find(item => item.value === methodology);
            radio.checked = true;
            radio.listeners.change();
            await new Promise(resolve => setImmediate(resolve));
            await new Promise(resolve => setImmediate(resolve));
        },
        async click(id) { await makeElement(id).listeners.click(); await new Promise(resolve => setImmediate(resolve)); }
    };
}

for (const methodology of ["Agile", "Waterfall", "Spiral", "Hybrid"]) {
    test(`${methodology} can be selected, validated, approved, persisted, and continued`, async () => {
        const page = createPage();
        await page.ready();
        await page.recommend();
        if (methodology !== "Agile") await page.select(methodology);
        const savedDraft = JSON.parse(page.storage.get("methodologyDraft_11"));
        assert.equal(savedDraft.data.selectedMethodology, methodology);
        assert.equal(page.radioInputs.find(item => item.value === methodology).checked, true);
        assert.equal(savedDraft.data.compatibility.status, methodology === "Agile" ? "recommended" : methodology === "Waterfall" ? "warning" : "compatible");
        if (methodology === "Waterfall") {
            assert.match(page.elements.get("compatibilityWarningMessage").textContent, /less suitable/);
            assert.equal(page.elements.get("approveMethodologyButton").disabled, true);
            await page.click("continueWithMethodologyButton");
            assert.equal(page.elements.get("approveMethodologyButton").disabled, false);
        } else {
            assert.equal(page.elements.get("approveMethodologyButton").disabled, false);
        }
        if (methodology === "Hybrid") {
            assert.ok(savedDraft.data.hybridPlan);
            assert.equal(page.elements.get("hybridPlanSection").hidden, false);
        }
        await page.click("approveMethodologyButton");
        assert.equal(page.window.location.href, "/pages/sdlc/sdlc.html?projectId=11");
        const approval = JSON.parse(page.storage.get("approvedMethodology_11"));
        assert.equal(approval.version, 1);
        assert.equal(approval.data.selectedMethodology, methodology);

        const reloaded = createPage(page.storage);
        await reloaded.ready();
        assert.equal(reloaded.elements.get("reviewSelectedMethodology").textContent, methodology);
        assert.equal(reloaded.elements.get("approveMethodologyButton").textContent, "Continue to SDLC Plan");
    });
}

test("invalid Hybrid plan data shows an actionable validation state and blocks approval", async () => {
    const page = createPage();
    await page.ready();
    await page.recommend();
    await page.select("Hybrid");
    page.elements.get("hybridPlanEditor").value = "{}";
    page.elements.get("hybridPlanEditor").listeners.input();
    assert.equal(page.elements.get("approveMethodologyButton").disabled, true);
    assert.match(page.elements.get("hybridPlanStatus").textContent, /incomplete/);
});

test("changing away from Hybrid clears its plan before another methodology is validated", async () => {
    const page = createPage();
    await page.ready();
    await page.recommend();
    await page.select("Hybrid");
    await page.select("Spiral");
    const draft = JSON.parse(page.storage.get("methodologyDraft_11"));
    assert.equal(draft.data.selectedMethodology, "Spiral");
    assert.equal(draft.data.hybridPlan, null);
    assert.equal(draft.data.compatibility.status, "compatible");
});
