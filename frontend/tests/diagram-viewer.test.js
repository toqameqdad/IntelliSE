const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");

function createElement(tag) {
    return {
        tagName: tag, attributes: {}, children: [], style: {}, listeners: {}, clientWidth: 900, clientHeight: 520,
        dataset: {}, textContent: "",
        setAttribute(key, value) { this.attributes[key] = String(value); },
        appendChild(child) { this.children.push(child); return child; },
        append(...children) { children.forEach(child => this.appendChild(child)); },
        replaceChildren(...children) { this.children = children; },
        addEventListener(name, callback) { this.listeners[name] = callback; },
        removeEventListener(name) { delete this.listeners[name]; },
        getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; },
        setPointerCapture() {},
        classList: { add() {}, remove() {}, toggle() {} }
    };
}

function loadViewer() {
    const observers = [];
    class MockResizeObserver {
        constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
        observe(target) { this.target = target; }
        disconnect() { this.disconnected = true; }
        trigger() { this.callback([{ target: this.target }]); }
    }
    const window = { ResizeObserver: MockResizeObserver };
    const document = { createElement, createElementNS: (_ns, tag) => createElement(tag) };
    const context = { window, document, ResizeObserver: MockResizeObserver, CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; Object.assign(this, options); } } };
    for (const file of ["frontend/shared/utils/diagram-layout.js", "frontend/shared/utils/diagram-zoom.js", "frontend/shared/components/diagram-viewer.js"]) {
        vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
    }
    return { viewer: window.IntelliSEDiagramViewer, observers };
}

test("read-only renderer uses shared layouts and fits all four approved diagram types", () => {
    const { viewer } = loadViewer();
    const fixtures = [
        ["context", { nodes: [{ id: "system", type: "system", label: "Project boundary with an intentionally long system label", x: 0, y: 0 }, { id: "entity", type: "entity", label: "External payment provider", x: 0, y: 0 }], edges: [{ id: "c1", source: "system", target: "entity", label: "Sends an extensive payment authorization response" }] }],
        ["useCase", { nodes: [{ id: "actor", type: "actor", label: "Authenticated project owner", x: 0, y: 0 }, { id: "case", type: "useCase", label: "Review every approved project deliverable", x: 0, y: 0 }], edges: [{ id: "u1", source: "actor", target: "case", label: "association" }] }],
        ["activity", { nodes: [{ id: "start", type: "start", label: "", x: 0, y: 0 }, { id: "decision", type: "decision", label: "Are all project dependencies approved and current?", x: 0, y: 0 }, { id: "fork", type: "fork", label: "", x: 0, y: 0 }, { id: "join", type: "join", label: "", x: 0, y: 0 }, { id: "end", type: "end", label: "", x: 0, y: 0 }], edges: [{ id: "a1", source: "start", target: "decision", label: "" }, { id: "a2", source: "decision", target: "fork", label: "Yes" }, { id: "a3", source: "decision", target: "end", label: "No" }, { id: "a4", source: "fork", target: "join", label: "" }] }],
        ["object", { nodes: [{ id: "o1", type: "object", label: "approvedProject : ProjectSnapshot", attributes: ["projectName = IntelliSE Graduation Defense Project", "approvalState = All required stages approved", "versionNumber = 3"], x: 0, y: 0 }, { id: "o2", type: "object", label: "owner : Account", attributes: ["role = ProjectOwner"], x: 0, y: 0 }], edges: [{ id: "o1-e", source: "o1", target: "o2", label: "owned by" }] }]
    ];
    for (const [type, data] of fixtures) {
        const container = createElement("div");
        const result = viewer.create({ container, data, type, controls: false, boundaryLabel: "Graduation Project" });
        assert.ok(result, `${type} should produce a view`);
        assert.ok(result.bounds.width > 0 && result.bounds.height > 0, `${type} should have complete bounds`);
        assert.match(result.svg.attributes.viewBox, /^-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+$/);
        assert.equal(result.svg.attributes["data-fit-view-box"], `${result.bounds.x} ${result.bounds.y} ${result.bounds.width} ${result.bounds.height}`);
        assert.equal(result.prepared.nodes.length, data.nodes.length, `${type} preserves approved nodes`);
        assert.equal(result.prepared.edges.length, data.edges.length, `${type} preserves approved relationships`);
    }
});

test("manual zoom changes only the viewBox and keeps the viewport size and center stable", () => {
    const { viewer } = loadViewer();
    const container = createElement("div");
    const result = viewer.create({ container, data: { nodes: [{ id: "a", type: "entity", label: "A", x: 0, y: 0 }, { id: "b", type: "entity", label: "B", x: 200, y: 100 }], edges: [{ id: "e", source: "a", target: "b", label: "rel" }] }, type: "context" });
    const viewport = result.viewport;
    const svg = result.svg;
    const groupsBefore = svg.children.length;
    const initial = result.getViewState();
    const zoomIn = result.stage.children[0].children.find(button => button.title === "Zoom in");
    const zoomOut = result.stage.children[0].children.find(button => button.title === "Zoom out");
    for (let i = 0; i < 10; i++) zoomIn.listeners.click();
    for (let i = 0; i < 10; i++) zoomOut.listeners.click();
    assert.equal(svg.children.length, groupsBefore, "zoom must not rebuild diagram groups");
    assert.equal(svg.attributes.width, "100%");
    assert.equal(svg.attributes.height, "100%");
    assert.equal(viewport.clientWidth, 900);
    assert.equal(viewport.clientHeight, 520);
    assert.ok(Math.abs(result.getViewState().center.x - initial.center.x) < 0.001);
    assert.ok(Math.abs(result.getViewState().center.y - initial.center.y) < 0.001);
    zoomIn.listeners.click();
    const reset = result.stage.children[0].children.find(button => button.title === "Reset view");
    reset.listeners.click();
    assert.equal(result.getViewState().zoom, 1);
    assert.equal(result.stage.children[0].children.find(element => element.className === "workspace-diagram-zoom-level").textContent, "100%");
});

test("resize preserves manual zoom and pan without rebuilding the SVG, and destroy disconnects observation", () => {
    const { viewer, observers } = loadViewer();
    const result = viewer.create({ container: createElement("div"), data: { nodes: [{ id: "a", type: "entity", label: "A", x: 0, y: 0 }, { id: "b", type: "entity", label: "B", x: 200, y: 100 }], edges: [] }, type: "context" });
    const zoomIn = result.stage.children[0].children.find(button => button.title === "Zoom in");
    zoomIn.listeners.click();
    const before = result.getViewState();
    result.viewport.listeners.pointerdown({ button: 0, target: { closest: () => null }, clientX: 40, clientY: 50, pointerId: 1 });
    result.viewport.listeners.pointermove({ clientX: 80, clientY: 70 });
    const panned = result.getViewState();
    assert.notEqual(panned.center.x, before.center.x);
    const count = result.svg.children.length;
    result.viewport.clientWidth = 760;
    result.viewport.clientHeight = 440;
    observers[0].trigger();
    const after = result.getViewState();
    assert.equal(after.zoom, before.zoom);
    assert.ok(Math.abs(after.center.x - panned.center.x) < 0.001);
    assert.ok(Math.abs(after.center.y - panned.center.y) < 0.001);
    assert.equal(result.svg.children.length, count);
    result.destroy();
    assert.equal(observers[0].disconnected, true);
});

test("modified wheel zoom holds the point under the cursor", () => {
    const { viewer } = loadViewer();
    const result = viewer.create({ container: createElement("div"), data: { nodes: [{ id: "a", type: "entity", label: "A", x: 0, y: 0 }, { id: "b", type: "entity", label: "B", x: 200, y: 100 }], edges: [] }, type: "context" });
    const before = result.getViewState().viewBox;
    const event = { ctrlKey: true, metaKey: false, deltaY: -1, clientX: 180, clientY: 250, preventDefault() { this.prevented = true; } };
    result.viewport.listeners.wheel(event);
    const after = result.getViewState().viewBox;
    const ratioX = event.clientX / result.viewport.clientWidth;
    const ratioY = event.clientY / result.viewport.clientHeight;
    assert.equal(event.prevented, true);
    assert.ok(Math.abs(before.x + before.width * ratioX - after.x - after.width * ratioX) < 0.001);
    assert.ok(Math.abs(before.y + before.height * ratioY - after.y - after.height * ratioY) < 0.001);
});
