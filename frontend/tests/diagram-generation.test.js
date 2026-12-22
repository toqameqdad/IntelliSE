const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const script = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");
const controller = fs.readFileSync(path.join(root, "backend/src/IntelliSE.API/Controllers/DiagramsController.cs"), "utf8");

test("diagram generation calls the authenticated project API for each AI diagram type", () => {
    assert.match(script, /api\.request\(`\/api\/projects\/\$\{encodeURIComponent\(projectId\)\}\/diagrams\/\$\{encodeURIComponent\(type\)\}\/generate`/);
    for (const type of ["context", "useCase", "activity", "object"]) assert.match(script, new RegExp(`type: "${type}"`));
    assert.match(controller, /\[Authorize\]/);
    assert.match(controller, /\["context"\]\s*=\s*"\/api\/ai\/diagrams\/context\/generate"/);
    assert.match(controller, /\["useCase"\]\s*=\s*"\/api\/ai\/diagrams\/use-case\/generate"/);
    assert.match(controller, /\["activity"\]\s*=\s*"\/api\/ai\/diagrams\/activity\/generate"/);
    assert.match(controller, /\["object"\]\s*=\s*"\/api\/ai\/diagrams\/object\/generate"/);
});

test("diagram generation refreshes approved SRS data and rejects legacy demo templates", () => {
    assert.match(script, /async function syncApprovedSrs\(\)/);
    assert.match(script, /source\.latestApprovedVersion/);
    assert.match(controller, /approvedRequirements = requirements/);
    assert.match(script, /isLegacySampleDiagram\(saved\.data, currentDiagramIndex\)/);
    assert.match(script, /!isLegacySampleDiagram\(approval\.data, index\)/);
    assert.doesNotMatch(script, /\/\* 7\. Mock Diagram Generation \*\//);
    assert.match(controller, /approvedSrs\.RequirementsVersionNumber/);
    assert.match(controller, /DiagramSourceValidator\.ContextEntitiesAreGrounded/);
});

test("AI context output is converted into a single-system directional context diagram", () => {
    assert.match(script, /nodes: \[\{ id: "system"/);
    assert.match(script, /result\.externalEntities/);
    assert.match(script, /result\.dataFlows/);
    assert.match(script, /function groupContextEdges\(edges\)/);
    assert.match(script, /edge\.labels\.join\("; "\)/);
    assert.match(script, /source: flow\.source, target: flow\.target, label: flow\.label/);
    assert.match(script, /labelLines\.forEach/);
    assert.match(script, /layout\.positionContextLabels\(data\)/);
    assert.match(script, /setAttribute\("marker-end", `url\(#\$\{markerId\}\)`\)/);
});
