const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const layout = require("../shared/utils/diagram-layout.js");

const root = path.resolve(__dirname, "../..");
const diagrams = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");
const fixtureRenderer = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");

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
            const lines = layout.wrapLabel(edge.label, 25);
            const width = Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
            const height = Math.max(40, lines.length * 25 + 18);
            return { left: point.x - width / 2, right: point.x + width / 2, top: point.y - 20, bottom: point.y - 20 + height };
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

test("context relationship labels avoid arrow paths as well as nodes and sibling labels", () => {
    const diagram = layout.layoutContext(sampleDiagram(Array.from({ length: 7 }, (_, index) => `Role ${index + 1}`)));
    const positioned = layout.positionContextLabels(diagram);
    for (const edge of positioned.edges) {
        if (!edge.label) continue;
        const lines = layout.wrapLabel(edge.label, 25);
        const width = Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
        const height = Math.max(40, lines.length * 25 + 18);
        const box = { left: edge.layoutLabel.x - width / 2, right: edge.layoutLabel.x + width / 2, top: edge.layoutLabel.y - 20, bottom: edge.layoutLabel.y - 20 + height };
        for (const routeEdge of positioned.edges) {
            const source = positioned.nodes.find(node => node.id === routeEdge.source);
            const target = positioned.nodes.find(node => node.id === routeEdge.target);
            const route = layout.contextRoute({ ...routeEdge, layoutLabel: null }, source, target, positioned.edges, positioned);
            assert.equal(layout.routeIntersectsBox(route.points, box, 12), false, `label ${edge.id} intersects arrow ${routeEdge.id}`);
        }
    }
});

test("context bounds ignore empty relationship labels while retaining visible route and label bounds", () => {
    const diagram = {
        nodes: [
            { id: "a", type: "entity", label: "Student", x: 100, y: 160 },
            { id: "s", type: "system", label: "University System", x: 520, y: 160 }
        ],
        edges: [
            { id: "empty", source: "a", target: "s", label: "", layoutLabel: { x: 80000, y: 90000 } },
            { id: "visible", source: "s", target: "a", label: "Course requests and schedule results" }
        ]
    };
    const positioned = layout.positionContextLabels(diagram);
    const bounds = layout.getBounds(positioned);
    assert.ok(bounds.width < 2000, "an invisible empty label must not inflate the viewBox");
    assert.ok(bounds.height < 2000, "an invisible empty label must not inflate the viewBox");
    const visible = positioned.edges.find(edge => edge.id === "visible");
    const visibleWidth = Math.min(340, Math.max(166, ...layout.wrapLabel(visible.label, 25).map(line => line.length * 9.2 + 34)));
    assert.ok(visible.layoutLabel.x - visibleWidth / 2 >= bounds.x);
    assert.ok(visible.layoutLabel.x + visibleWidth / 2 <= bounds.x + bounds.width);
});

test("use case bounds retain connector, arrow, and dependency-label extents beyond the UML boundary", () => {
    const data = {
        systemBoundary: { x: 0, y: 0, width: 500, height: 300 },
        nodes: [
            { id: "actor", type: "actor", label: "Student", x: -120, y: 150 },
            { id: "case", type: "useCase", label: "Register", x: 250, y: 150 }
        ],
        edges: [{ id: "assoc", source: "actor", target: "case", label: "" }]
    };
    const bounds = layout.getUseCaseBounds(data);
    assert.ok(bounds.x <= -120 - layout.useCaseDimensions(data.nodes[0]).width / 2);
    assert.ok(bounds.x + bounds.width >= 500);
    assert.ok(bounds.y <= 0 && bounds.y + bounds.height >= 300);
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

test("use case layout balances cases across a landscape boundary and keeps actors outside", () => {
    const nodes = [
        { id: "student", type: "actor", label: "Student" },
        { id: "admin", type: "actor", label: "Administrator" },
        { id: "instructor", type: "actor", label: "Instructor" },
        ...Array.from({ length: 12 }, (_, index) => ({ id: `case-${index}`, type: "useCase", label: `University service workflow ${index + 1}` }))
    ];
    const edges = nodes.filter(node => node.type === "useCase").flatMap((item, index) => [
        { id: `student-${index}`, source: "student", target: item.id, label: "" },
        { id: `admin-${index}`, source: "admin", target: item.id, label: "" },
        ...(index % 2 ? [{ id: `instructor-${index}`, source: "instructor", target: item.id, label: "" }] : [])
    ]);
    const diagram = layout.layoutUseCase({ nodes, edges, systemName: "University Management System" });
    const cases = diagram.nodes.filter(node => node.type === "useCase");
    const actors = diagram.nodes.filter(node => node.type === "actor");
    assert.equal(new Set(cases.map(node => Math.round(node.x))).size, 3, "many use cases should use multiple columns");
    assert.ok(cases.every(node => node.x > diagram.systemBoundary.x && node.x < diagram.systemBoundary.x + diagram.systemBoundary.width));
    assert.ok(actors.every(node => node.x < diagram.systemBoundary.x || node.x > diagram.systemBoundary.x + diagram.systemBoundary.width));
    assert.ok(cases.every(node => layout.useCaseDimensions(node).width >= 300));
    assert.equal(diagram.edges.length, edges.length);
    assert.deepEqual(diagram.edges.map(edge => edge.id), edges.map(edge => edge.id));
    const bounds = layout.getUseCaseBounds(diagram);
    assert.ok(bounds.width > bounds.height, "use case canvas should be landscape oriented");
    assert.ok(bounds.x <= Math.min(...actors.map(node => node.x - layout.useCaseDimensions(node).width / 2)));
    assert.ok(bounds.x + bounds.width >= Math.max(...actors.map(node => node.x + layout.useCaseDimensions(node).width / 2)));
    assert.ok(bounds.y <= Math.min(...actors.map(node => node.y - layout.useCaseDimensions(node).height / 2)), "export bounds should include the complete actor figures");
    assert.ok(bounds.y + bounds.height >= Math.max(...actors.map(node => node.y + layout.useCaseDimensions(node).height / 2)), "export bounds should include actor labels and feet");
});

test("small multi-case diagrams use two balanced columns", () => {
    const data = { nodes: Array.from({ length: 4 }, (_, index) => ({ id: `c${index}`, type: "useCase", label: `Academic service ${index + 1}` })), edges: [] };
    const arranged = layout.layoutUseCase(data);
    assert.equal(new Set(arranged.nodes.map(node => node.x)).size, 2);
    assert.ok(layout.getUseCaseBounds(arranged).width > layout.getUseCaseBounds(arranged).height);
});

test("use case rows expand for long labels without node collisions", () => {
    const nodes = Array.from({ length: 6 }, (_, index) => ({
        id: `case-${index}`,
        type: "useCase",
        label: index === 2 ? "Review all prerequisites, enrollment limits, schedule conflicts, and course eligibility" : `University service workflow ${index + 1}`
    }));
    const arranged = layout.layoutUseCase({ nodes, edges: [] });
    const cases = arranged.nodes;
    for (let a = 0; a < cases.length; a++) {
        const firstSize = layout.useCaseDimensions(cases[a]);
        for (let b = a + 1; b < cases.length; b++) {
            const secondSize = layout.useCaseDimensions(cases[b]);
            const overlap = Math.abs(cases[a].x - cases[b].x) < (firstSize.width + secondSize.width) / 2 && Math.abs(cases[a].y - cases[b].y) < (firstSize.height + secondSize.height) / 2;
            assert.equal(overlap, false, `use cases ${cases[a].id} and ${cases[b].id} must remain separated`);
        }
    }
});

test("diagram renderer applies larger readable typography to activity, context, use case, object, and connector labels", () => {
    assert.match(diagrams, /\["activity", "decision"\]\.includes\(node\.type\) \? 20/);
    assert.match(diagrams, /node\.type === "actor" \? 20 : 19/);
    assert.match(diagrams, /\["system", "entity"\]\.includes\(node\.type\) \? 19/);
    assert.match(diagrams, /"font-size": 17, "font-weight": 650, "text-decoration": "underline"/);
    assert.match(diagrams, /"font-size": objectLinkLabel \? 15 : umlDependency \? 16 : 18/);
    assert.match(diagrams, /dy: lineIndex === 0 \? 0 : 21/);
});

test("use case associations connect directly to actor figures and ellipse boundaries", () => {
    const actor = { id: "student", type: "actor", x: 0, y: 0 };
    const useCase = { id: "register", type: "useCase", x: 300, y: 100, label: "Register for Courses" };
    const route = layout.useCaseAssociationRoute(actor, useCase);
    assert.equal(route.points.length, 2, "UML associations should use one direct segment");
    assert.ok(Math.abs(route.points[0].x - 25) < 0.01, "actor endpoint should touch the visible stick figure");
    const dimensions = layout.useCaseDimensions(useCase);
    const ellipse = ((route.points[1].x - useCase.x) / (dimensions.width / 2)) ** 2 + ((route.points[1].y - useCase.y) / (dimensions.height / 2)) ** 2;
    assert.ok(Math.abs(ellipse - 1) < 0.001, "use-case endpoint should touch the ellipse");
});

test("include and extend labels use UML text beside an in-boundary orthogonal dependency route", () => {
    assert.match(diagrams, /return "<<include>>"/);
    assert.match(diagrams, /return "<<extend>>"/);
    assert.match(diagrams, /routeX \+ 65/);
    assert.match(fixtureRenderer, /function getDisplayEdgeLabel/);
    assert.match(fixtureRenderer, /routeX \+ 65/);
    const arranged = layout.layoutUseCase({ nodes: [
        { id: "first", type: "useCase", label: "Browse courses" },
        { id: "second", type: "useCase", label: "View results" }
    ], edges: [{ id: "inc", source: "first", target: "second", label: "includes" }] });
    assert.equal(arranged.systemBoundary.height, 438, "the system boundary must expand with readable use case rows and gaps");
});

test("diagram-specific activity and object layouts keep nodes distinct and retain topology", () => {
    const activity = { nodes: Array.from({ length: 7 }, (_, index) => ({ id: `a${index}`, type: index === 0 ? "start" : "activity", label: `Step ${index}` })), edges: Array.from({ length: 6 }, (_, index) => ({ id: `f${index}`, source: `a${index}`, target: `a${index + 1}` })) };
    const arrangedActivity = layout.layoutActivity(activity);
    assert.deepEqual(arrangedActivity.edges, activity.edges);
    assert.ok(arrangedActivity.nodes[6].y > arrangedActivity.nodes[0].y);
    const objects = { nodes: Array.from({ length: 9 }, (_, index) => ({ id: `o${index}`, type: "object", label: `object${index} : Course` })), edges: [{ id: "link", source: "o0", target: "o8", label: "related" }] };
    const arrangedObjects = layout.layoutObject(objects);
    assert.deepEqual(arrangedObjects.edges, objects.edges);
    assert.equal(new Set(arrangedObjects.nodes.map(node => `${node.x},${node.y}`)).size, objects.nodes.length);
});

test("activity nodes use content-based minimum sizes and decisions reserve a proportionate diamond", () => {
    const shortAction = layout.activityNodeDimensions({ type: "activity", label: "Sign in" });
    const longAction = layout.activityNodeDimensions({ type: "activity", label: "Review the complete course schedule and verify enrollment constraints" });
    const decision = layout.activityNodeDimensions({ type: "decision", label: "Prerequisites and seat capacity valid?" });
    const start = layout.activityNodeDimensions({ type: "start", label: "" });
    const final = layout.activityNodeDimensions({ type: "end", label: "" });
    assert.ok(shortAction.width >= 300 && shortAction.height >= 104);
    assert.ok(longAction.width >= shortAction.width);
    assert.ok(longAction.height > shortAction.height, "multi-line actions must reserve more text height");
    assert.ok(decision.width >= 220 && decision.height >= 150);
    assert.ok(decision.width / decision.height > 1, "decision diamonds need enough width for readable text");
    assert.deepEqual(start, { width: 42, height: 42, lines: [] });
    assert.deepEqual(final, { width: 42, height: 42, lines: [] });
});

test("activity layout spaces vertical layers by actual node heights and separates parallel branches", () => {
    const source = {
        nodes: [
            { id: "start", type: "start", label: "" },
            { id: "decision", type: "decision", label: "Course requirements and capacity valid?" },
            { id: "register", type: "activity", label: "Complete course registration" },
            { id: "notify", type: "activity", label: "Send enrollment confirmation" },
            { id: "end", type: "end", label: "" }
        ],
        edges: [
            { id: "a", source: "start", target: "decision" },
            { id: "b", source: "decision", target: "register" },
            { id: "c", source: "decision", target: "notify" },
            { id: "d", source: "register", target: "end" },
            { id: "e", source: "notify", target: "end" }
        ]
    };
    const arranged = layout.layoutActivity(source);
    const byId = new Map(arranged.nodes.map(node => [node.id, node]));
    const decision = byId.get("decision");
    const register = byId.get("register");
    const decisionSize = layout.activityNodeDimensions(decision);
    const registerSize = layout.activityNodeDimensions(register);
    assert.ok(register.y - decision.y >= decisionSize.height / 2 + registerSize.height / 2 + 48);
    const left = byId.get("register");
    const right = byId.get("notify");
    const leftSize = layout.activityNodeDimensions(left);
    const rightSize = layout.activityNodeDimensions(right);
    assert.ok(right.x - left.x >= leftSize.width / 2 + rightSize.width / 2 + 72);
    assert.equal(arranged.edges.length, source.edges.length);
});

test("decision branch labels stay beside vertical and horizontal routes without node, route, or sibling collisions", () => {
    const data = {
        nodes: [
            { id: "d1", type: "decision", label: "Access valid?" },
            { id: "ok", type: "activity", label: "Open dashboard" },
            { id: "retry", type: "activity", label: "Retry sign in" },
            { id: "d2", type: "decision", label: "Course available?" },
            { id: "enroll", type: "activity", label: "Complete enrollment" }
        ],
        edges: [
            { id: "yes-vertical", source: "d1", target: "ok", label: "Yes" },
            { id: "no-horizontal", source: "d1", target: "retry", label: "No" },
            { id: "yes-second", source: "d2", target: "enroll", label: "Yes" }
        ]
    };
    const routes = new Map([
        ["yes-vertical", { points: [{ x: 300, y: 130 }, { x: 300, y: 170 }, { x: 300, y: 195 }] }],
        ["no-horizontal", { points: [{ x: 350, y: 100 }, { x: 400, y: 100 }, { x: 450, y: 100 }] }],
        ["yes-second", { points: [{ x: 600, y: 130 }, { x: 600, y: 175 }, { x: 600, y: 210 }] }]
    ]);
    const nodeBoxes = [
        { left: 245, right: 355, top: 65, bottom: 135 },
        { left: 250, right: 350, top: 195, bottom: 275 },
        { left: 400, right: 500, top: 65, bottom: 145 },
        { left: 545, right: 655, top: 65, bottom: 135 },
        { left: 540, right: 660, top: 210, bottom: 290 }
    ];
    const positioned = layout.positionActivityBranchLabels(data, routes, nodeBoxes);
    const labels = positioned.edges;
    assert.equal(labels.length, 3);
    assert.deepEqual(labels.map(edge => edge.label), ["Yes", "No", "Yes"]);
    assert.equal(labels[0].layoutBranchDirection, "down");
    assert.equal(labels[1].layoutBranchDirection, "right");
    assert.ok(labels.every(edge => edge.layoutLabel && edge.layoutLabelBounds));

    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (let index = 0; index < labels.length; index++) {
        const box = labels[index].layoutLabelBounds;
        for (const nodeBox of nodeBoxes) assert.equal(overlaps(box, nodeBox), false, `${labels[index].label} must clear nodes`);
        for (const [routeId, route] of routes) assert.equal(layout.routeIntersectsBox(route.points, box, 13), false, `${labels[index].label} must clear ${routeId}`);
        for (let other = index + 1; other < labels.length; other++) assert.equal(overlaps(box, labels[other].layoutLabelBounds), false, "branch labels must not overlap");
    }
});

test("object dimensions reserve readable attribute compartments and one-object layouts stay singular", () => {
    const object = { id: "student", type: "object", label: "student17 : Student", attributes: ["studentId = 1042", "year = Senior"] };
    const dimensions = layout.objectDimensions(object);
    assert.equal(dimensions.height, dimensions.headerHeight + 18 + 2 * 25);
    assert.ok(dimensions.width >= 210);
    assert.equal(dimensions.attributes.length, 2);
    const plainObject = layout.objectDimensions({ id: "course", type: "object", label: "course1 : Course" });
    assert.equal(plainObject.hasAttributes, false);
    assert.equal(plainObject.height, plainObject.headerHeight, "attribute-free instances should have no empty compartment");
    assert.match(diagrams, /if \(dimensions\.hasAttributes\) group\.appendChild/);
    assert.match(diagrams, /displacement > 12 && type !== "object"/);
    const arranged = layout.layoutObject({ nodes: [object], edges: [] });
    assert.equal(arranged.objectGrid.columns, 1);
    assert.equal(arranged.objectGrid.rows, 1);
    assert.match(diagrams, /item\.attributes/);
    assert.match(diagrams, /node\.type === "fork" \|\| node\.type === "join"/);
    assert.match(fixtureRenderer, /layout\.objectDimensions\(node\)/);
});

test("object layout keeps relationship neighbors together and leaves disconnected instances as separate groups", () => {
    const data = {
        nodes: ["student", "course", "instructor", "admin"].map(id => ({ id, type: "object", label: `${id}1 : ${id}` })),
        edges: [{ id: "registers", source: "student", target: "course", label: "registersFor" }, { id: "teaches", source: "instructor", target: "course", label: "teaches" }]
    };
    const arranged = layout.layoutObject(data);
    const byId = new Map(arranged.nodes.map(node => [node.id, node]));
    const connectedDistance = Math.hypot(byId.get("student").x - byId.get("course").x, byId.get("student").y - byId.get("course").y);
    const unrelatedDistance = Math.hypot(byId.get("student").x - byId.get("admin").x, byId.get("student").y - byId.get("admin").y);
    assert.ok(connectedDistance < unrelatedDistance, "connected graph nodes should be closer than an isolated instance");
    assert.match(diagrams, /if \(type === "object"\) \{\s*edge\.layoutLabel = base;/);
});

test("object path graphs use one aligned row with short label-safe direct links", () => {
    const data = {
        nodes: ["admin", "student", "course", "instructor"].map(id => ({ id, type: "object", label: `${id}1 : ${id}` })),
        edges: [
            { id: "admin-student", source: "admin", target: "student", label: "manages" },
            { id: "student-course", source: "student", target: "course", label: "registersFor" },
            { id: "instructor-course", source: "instructor", target: "course", label: "manages" }
        ]
    };
    const arranged = layout.layoutObject(data);
    assert.equal(arranged.objectGrid.arrangement, "path");
    assert.equal(new Set(arranged.nodes.map(node => node.y)).size, 1, "path links should need no elbows");
    const ordered = arranged.nodes.slice().sort((a, b) => a.x - b.x);
    const edges = new Set(data.edges.map(edge => [edge.source, edge.target].sort().join("|")));
    for (let index = 1; index < ordered.length; index++) {
        assert.ok(edges.has([ordered[index - 1].id, ordered[index].id].sort().join("|")), "successive objects should be connected");
        const previousSize = layout.objectDimensions(ordered[index - 1]);
        const currentSize = layout.objectDimensions(ordered[index]);
        const gap = ordered[index].x - ordered[index - 1].x - (previousSize.width + currentSize.width) / 2;
        assert.ok(gap >= 96, "each association has a compact, readable label span");
    }
    assert.match(diagrams, /if \(pair\.length === 1 && aligned\)\s*\{\s*points = \[start, end\];/);
});

test("object cyclic graphs keep every object distinct and retain all associations", () => {
    const data = {
        nodes: ["a", "b", "c", "d", "e"].map(id => ({ id, type: "object", label: `${id}1 : Record` })),
        edges: [{ id: "ab", source: "a", target: "b" }, { id: "bc", source: "b", target: "c" }, { id: "cd", source: "c", target: "d" }, { id: "da", source: "d", target: "a" }, { id: "ce", source: "c", target: "e" }]
    };
    const arranged = layout.layoutObject(data);
    assert.equal(arranged.edges.length, data.edges.length);
    assert.equal(new Set(arranged.nodes.map(node => `${node.x},${node.y}`)).size, data.nodes.length);
    for (let first = 0; first < arranged.nodes.length; first++) {
        const a = arranged.nodes[first];
        const sizeA = layout.objectDimensions(a);
        for (let second = first + 1; second < arranged.nodes.length; second++) {
            const b = arranged.nodes[second];
            const sizeB = layout.objectDimensions(b);
            const overlaps = Math.abs(a.x - b.x) < (sizeA.width + sizeB.width) / 2 && Math.abs(a.y - b.y) < (sizeA.height + sizeB.height) / 2;
            assert.equal(overlaps, false, `${a.id} and ${b.id} should not overlap`);
        }
    }
});

test("long object paths wrap into aligned rows instead of an overwide canvas", () => {
    const nodes = Array.from({ length: 8 }, (_, index) => ({ id: `n${index}`, type: "object", label: `record${index} : Record` }));
    const edges = nodes.slice(1).map((node, index) => ({ id: `e${index}`, source: nodes[index].id, target: node.id, label: "connects" }));
    const arranged = layout.layoutObject({ nodes, edges });
    assert.equal(arranged.objectGrid.rows, 2);
    const ordered = nodes.map(node => arranged.nodes.find(candidate => candidate.id === node.id));
    for (let index = 1; index < ordered.length; index++) {
        const sameRow = Math.abs(ordered[index].y - ordered[index - 1].y) < 1;
        const alignedTurn = Math.abs(ordered[index].x - ordered[index - 1].x) < 1;
        assert.ok(sameRow || alignedTurn, "wrapped path links remain straight or turn once without an offset crossover");
    }
});

test("object star layouts align the hub spokes and reserve clear label spans", () => {
    const data = {
        nodes: ["student", "course", "instructor", "admin"].map(id => ({ id, type: "object", label: `${id}1 : ${id}` })),
        edges: [
            { id: "registers", source: "student", target: "course", label: "registersFor" },
            { id: "teaches", source: "instructor", target: "course", label: "manages" },
            { id: "administers", source: "admin", target: "course", label: "manages" }
        ]
    };
    const arranged = layout.layoutObject(data);
    const byId = new Map(arranged.nodes.map(node => [node.id, node]));
    assert.equal(arranged.objectGrid.hubId, "course");
    assert.equal(byId.get("student").y, byId.get("course").y);
    assert.equal(byId.get("admin").y, byId.get("course").y);
    assert.equal(byId.get("instructor").x, byId.get("course").x);
    for (const edge of data.edges) {
        const source = byId.get(edge.source);
        const target = byId.get(edge.target);
        const horizontal = Math.abs(source.y - target.y) < 1;
        const sourceSize = layout.objectDimensions(source);
        const targetSize = layout.objectDimensions(target);
        const nodeGap = horizontal
            ? Math.abs(target.x - source.x) - (sourceSize.width + targetSize.width) / 2
            : Math.abs(target.y - source.y) - (sourceSize.height + targetSize.height) / 2;
        const labelWidth = Math.max(58, edge.label.length * 8 + 16);
        assert.ok(nodeGap >= labelWidth + 36, `${edge.label} label has space from both object borders`);
    }
    assert.match(diagrams, /if \(pair\.length === 1 && aligned\)\s*\{\s*points = \[start, end\];/);
    assert.match(diagrams, /Math\.max\(58, Math\.max\(\.\.\.lines\.map\(line => line\.length\), 1\) \* 8 \+ 16\)/);
});

test("object grid spacing adapts to content-based object widths", () => {
    const data = {
        nodes: [
            { id: "a", type: "object", label: "student : Student", attributes: ["id = 1042"] },
            { id: "b", type: "object", label: "universityEnrollmentRecord : CourseEnrollment", attributes: ["enrollmentStatus = confirmed", "registeredAt = 2026-05-14"] },
            { id: "c", type: "object", label: "course : Course", attributes: ["code = CS-402"] }
        ],
        edges: []
    };
    const arranged = layout.layoutObject(data);
    const firstRow = arranged.nodes.filter(node => Math.abs(node.y - arranged.nodes[0].y) < 0.01).sort((a, b) => a.x - b.x);
    for (let index = 1; index < firstRow.length; index++) {
        const previous = layout.objectDimensions(firstRow[index - 1]);
        const current = layout.objectDimensions(firstRow[index]);
        assert.ok(firstRow[index].x - firstRow[index - 1].x >= (previous.width + current.width) / 2 + 76);
    }
});

test("editor supports background canvas panning without persisting a diagram change", () => {
    assert.match(diagrams, /canvas\.scrollLeft = initialScrollLeft - deltaX/);
    assert.match(diagrams, /canvas\.scrollTop = initialScrollTop - deltaY/);
    const panning = diagrams.slice(diagrams.indexOf("const initialScrollLeft"), diagrams.indexOf("canvas.appendChild(svg)"));
    assert.doesNotMatch(panning, /saveDiagram\(/);
});

test("activity back edges remain intact without inflating layer depth", () => {
    const activity = {
        nodes: ["start", "authenticate", "decision", "show", "retry", "end"].map((id, index) => ({ id, type: index === 0 ? "start" : index === 2 ? "decision" : index === 5 ? "end" : "activity", label: id })),
        edges: [
            { id: "1", source: "start", target: "authenticate" }, { id: "2", source: "authenticate", target: "decision" },
            { id: "3", source: "decision", target: "show" }, { id: "4", source: "decision", target: "retry" },
            { id: "5", source: "show", target: "end" }, { id: "loop", source: "retry", target: "authenticate" }
        ]
    };
    const arranged = layout.layoutActivity(activity);
    assert.deepEqual(arranged.edges, activity.edges);
    assert.ok(Math.max(...arranged.nodes.map(node => node.y)) - Math.min(...arranged.nodes.map(node => node.y)) < 800);
});
