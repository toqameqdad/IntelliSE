const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const layout = require("../shared/utils/diagram-layout.js");

const root = path.resolve(__dirname, "../..");
const diagrams = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");

function sampleDiagram(names) {
    const nodes = [{ id: "system", type: "system", label: "University Management System", x: 0, y: 0 }];
    names.forEach((name, index) => nodes.push({ id: `entity-${index}`, type: "entity", label: name, x: 0, y: 0 }));
    const edges = names.flatMap((_, index) => [
        { id: `in-${index}`, source: `entity-${index}`, target: "system", label: "Submit authentication and course registration information" },
        { id: `out-${index}`, source: "system", target: `entity-${index}`, label: "Return schedules, grades, attendance, and notifications" }
    ]);
    return { nodes, edges };
}

test("context layout dynamically positions varying entity counts around one system", () => {
    for (const count of [1, 2, 3, 7, 12]) {
        const original = sampleDiagram(Array.from({ length: count }, (_, index) => `External Role ${index + 1}`));
        const laidOut = layout.layoutContext(original);
        const system = laidOut.nodes.find(node => node.id === "system");
        const positions = new Set(laidOut.nodes.filter(node => node.id !== "system").map(node => `${node.x},${node.y}`));
        assert.ok(system.x > 0 && system.y > 0);
        assert.equal(positions.size, count);
        assert.equal(laidOut.edges.length, original.edges.length);
        assert.deepEqual(laidOut.edges, original.edges, "layout must retain all directional flow content");
        for (let first = 0; first < laidOut.nodes.length; first++) {
            const a = laidOut.nodes[first];
            const sizeA = layout.nodeDimensions(a);
            for (let second = first + 1; second < laidOut.nodes.length; second++) {
                const b = laidOut.nodes[second];
                const sizeB = layout.nodeDimensions(b);
                const intersects = Math.abs(a.x - b.x) < (sizeA.width + sizeB.width) / 2 && Math.abs(a.y - b.y) < (sizeA.height + sizeB.height) / 2;
                assert.equal(intersects, false, `nodes overlap with ${count} external entities`);
            }
        }
    }
});

test("flow label placement avoids every node and other flow labels for dense diagrams", () => {
    for (const count of [1, 2, 3, 7, 12, 20]) {
        const diagram = layout.layoutContext(sampleDiagram(Array.from({ length: count }, (_, index) => `External Role ${index + 1}`)));
        const positioned = layout.positionContextLabels(diagram);
        const boxes = positioned.edges.map(edge => {
            const point = edge.layoutLabel;
            const lines = layout.wrapLabel(edge.label, 28);
            const width = Math.min(260, Math.max(138, Math.max(...lines.map(line => line.length), 1) * 7.5 + 22));
            const height = Math.max(28, lines.length * 17 + 12);
            return { left: point.x - width / 2, right: point.x + width / 2, top: point.y - 13, bottom: point.y - 13 + height };
        });
        const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        for (let first = 0; first < boxes.length; first++) {
            for (let second = first + 1; second < boxes.length; second++) assert.equal(overlaps(boxes[first], boxes[second]), false, `flow labels overlap with ${count} entities`);
            for (const node of positioned.nodes) {
                const size = layout.nodeDimensions(node);
                const box = { left: node.x - size.width / 2, right: node.x + size.width / 2, top: node.y - size.height / 2, bottom: node.y + size.height / 2 };
                assert.equal(overlaps(boxes[first], box), false, `flow label overlaps node ${node.label}`);
            }
        }
    }
});

test("opposing context flows receive independent orthogonal routes and label positions", () => {
    const diagram = layout.layoutContext(sampleDiagram(["Student"]));
    const entity = diagram.nodes.find(node => node.id === "entity-0");
    const system = diagram.nodes.find(node => node.id === "system");
    const inbound = layout.contextRoute(diagram.edges[0], entity, system, diagram.edges, diagram);
    const outbound = layout.contextRoute(diagram.edges[1], system, entity, diagram.edges, diagram);
    assert.ok(inbound.points.length >= 3);
    assert.ok(outbound.points.length >= 3);
    assert.notDeepEqual(inbound.points, outbound.points);
    assert.notDeepEqual(inbound.labelPoint, outbound.labelPoint);
    assert.ok(inbound.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test("long node and flow labels wrap and the renderer uses adaptive bounds and SVG paths", () => {
    const long = "Academic department administration and semester scheduling with automatic notifications";
    const wrapped = layout.wrapLabel(long, 18);
    assert.ok(wrapped.length > 2);
    assert.equal(wrapped.join(" "), long);
    const diagram = layout.layoutContext(sampleDiagram([long, "Instructor", "Administrator"]));
    const bounds = layout.getBounds(diagram);
    for (const node of diagram.nodes) {
        const size = layout.nodeDimensions(node);
        assert.ok(node.x - size.width / 2 >= bounds.x);
        assert.ok(node.x + size.width / 2 <= bounds.x + bounds.width);
        assert.ok(node.y - size.height / 2 >= bounds.y);
        assert.ok(node.y + size.height / 2 <= bounds.y + bounds.height);
    }
    assert.match(diagrams, /layout\.contextRoute\(edge, source, target, displayData\.edges, displayData\)/);
    assert.match(diagrams, /svgElement\("path", \{ d: pathData/);
    assert.match(diagrams, /layout\.layoutContext\(diagramData\)/);
});
