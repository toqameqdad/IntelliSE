const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const script = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");
const fixtures = fs.readFileSync(path.join(root, "frontend/shared/utils/diagram-fixtures.js"), "utf8");
const fixturePage = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagram-fixtures.html"), "utf8");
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

test("all four approved diagrams reveal a project-scoped Continue to Methodology action", () => {
    const html = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.html"), "utf8");
    assert.match(html, /id="diagramContinueArea"[^>]*hidden/);
    assert.match(html, /id="continueToMethodology"[^>]*>Continue to Methodology/);
    assert.match(script, /const diagramsApproved = allDiagramsApproved\(\)/);
    assert.match(script, /continueArea\.hidden = !diagramsApproved \|\| !projectId/);
    assert.match(script, /projectUrl\(window\.IntelliSERoutes\.methodology, projectId\)/);
    assert.match(script, /function allDiagramsApproved\(\)[\s\S]*?diagramTypes\.every\([\s\S]*?isApproved\(index\)/);
    assert.doesNotMatch(script, /window\.location\.href = window\.IntelliSERoutes\.methodology/);
});

test("AI context output is converted into a single-system directional context diagram", () => {
    assert.match(script, /nodes: \[\{ id: "system"/);
    assert.match(script, /result\.externalEntities/);
    assert.match(script, /result\.dataFlows/);
    assert.match(script, /function groupContextEdges\(edges\)/);
    assert.match(script, /edge\.labels\.join\("; "\)/);
    assert.match(script, /source: flow\.source, target: flow\.target, label: flow\.label/);
    assert.match(script, /labelLines\.forEach/);
    assert.match(script, /layout\.positionContextLabels\(arranged\)/);
    assert.match(script, /line\.setAttribute\("marker-end", `url\(#\$\{umlDependency/);
});

test("isolated browser fixtures use the production renderer without invoking generation or approval", () => {
    for (const type of ["context", "useCase", "activity"]) {
        assert.match(fixtures, new RegExp(`type === "${type}"`));
    }
    assert.match(fixtures, /student17 : Student/);
    assert.match(script, /new URLSearchParams\(window\.location\.search\)\.get\("diagram-fixture"\)/);
    assert.match(script, /Fixture data is not saved/);
    assert.match(script, /Fixture changes are temporary/);
    for (const type of ["context", "useCase", "activity", "object"]) assert.match(fixturePage, new RegExp(`diagram-fixture=${type}`));
    assert.match(fixturePage, /editable=1/);
    assert.doesNotMatch(fixturePage, /<script/);
    const fixtureBranch = script.slice(script.indexOf("const fixtureType =")).split("    try {")[0];
    assert.ok(fixtureBranch.length > 0);
    assert.doesNotMatch(fixtureBranch, /saveDiagram\(\)|saveApprovedVersion\(\)|syncApprovedSrs\(\)/);
});
