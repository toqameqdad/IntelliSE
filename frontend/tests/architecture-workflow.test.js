const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Architecture Design has a standalone clean and html route and persisted editor", () => {
    const routes = read("shared/utils/routes.js");
    const page = read("pages/architecture/architecture.html");
    const script = read("pages/architecture/architecture.js");
    assert.match(routes, /architecture:\s*"\/pages\/architecture\/architecture\.html"/);
    assert.match(routes, /"architecture"/);
    assert.match(page, /Architecture Design/);
    for (const action of ["generate", "draft", "approve", "versions"]) assert.ok(script.includes(`"${action}"`) || script.includes(`/${action}`));
});

test("Architecture is approved before new diagrams and approved context reaches diagram AI", () => {
    const diagrams = read("pages/diagrams/diagrams.js");
    const api = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/DiagramsController.cs"), "utf8");
    assert.match(diagrams, /Architecture Approval Required/);
    assert.match(diagrams, /architecture\.isApproved/);
    assert.match(api, /approvedArchitecture\s*=\s*architectureContext/);
    assert.match(api, /project\.ArchitectureRequired && architectureContext is null/);
    const srsApi = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/SrsController.cs"), "utf8");
    const migration = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.Infrastructure/Migrations/20261229120000_AddArchitectureWorkflow.cs"), "utf8");
    assert.match(srsApi, /project\.ArchitectureRequired = true/);
    assert.match(migration, /ArchitectureRequired.*defaultValue: false/);
    assert.match(read("pages/workspace/workspace.js"), /id: "architecture"/);
});

test("Persisted approved version survives a newer draft and remains the diagram context", () => {
    const architectureApi = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/ArchitectureController.cs"), "utf8");
    const diagramsApi = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/DiagramsController.cs"), "utf8");
    const page = read("pages/architecture/architecture.js");
    assert.match(architectureApi, /IsApprovedForCurrentSrs\(latest\?\.SrsVersionNumber, source\?\.VersionNumber\)/);
    assert.match(architectureApi, /draftIsApproved\s*=\s*draftMatchesApproved/);
    assert.doesNotMatch(architectureApi, /isApproved\s*=\s*latest\s+is\s+not\s+null\s*&&\s*latest\.Content\s*==\s*doc/);
    assert.match(diagramsApi, /architectureVersion\.SrsVersionNumber\s*==\s*approvedSrs\.VersionNumber\s*\?\s*architectureVersion\.Content/);
    assert.doesNotMatch(diagramsApi, /architectureDocument\.DraftContent\s*==\s*architectureVersion\.Content/);
    assert.match(page, /state\.draftIsApproved\s*=\s*Boolean\(data\?\.draftIsApproved/);
    assert.match(page, /Version \$\{state\.currentVersion\} remains immutable and available in Version History/);
    assert.match(page, /continueLink\.href\s*=\s*window\.IntelliSERoutes\.projectUrl\("\/pages\/diagrams\/diagrams\.html",\s*state\.project\.id\)/);
    assert.match(page, /continueLink\.hidden\s*=\s*!state\.approved/);
});

test("Hybrid remains an additional methodology and feeds SDLC phase planning", () => {
    assert.match(read("pages/methodology/methodology.html"), /value="Hybrid"/);
    assert.match(read("pages/methodology/methodology.js"), /"Hybrid"/);
    assert.match(read("pages/sdlc/sdlc.js"), /Hybrid:\s*\[/);
    const schemas = fs.readFileSync(path.resolve(root, "../ai/schemas.py"), "utf8");
    assert.match(schemas, /Literal\["Agile", "Waterfall", "Spiral", "Hybrid"\]/);
    const methodScript = read("pages/methodology/methodology.js");
    const hybridApi = fs.readFileSync(path.resolve(root, "../backend/src/IntelliSE.API/Controllers/MethodologyController.cs"), "utf8");
    assert.match(methodScript, /\/methodology\/hybrid\/generate/);
    assert.match(methodScript, /hybridPlanEditor/);
    assert.match(methodScript, /function saveHybridPlanDraft/);
    assert.match(methodScript, /saveApprovedVersion\(\)/);
    assert.match(hybridApi, /approved\.Content/);
    assert.match(read("pages/sdlc/sdlc.js"), /hybridMethodologyPlan/);
});

test("Hybrid AI plan covers practices, phase gates, strategy, and optional Spiral validation", () => {
    const aiSchemas = fs.readFileSync(path.resolve(root, "../ai/schemas.py"), "utf8");
    const aiService = fs.readFileSync(path.resolve(root, "../ai/gemini_service.py"), "utf8");
    assert.match(aiSchemas, /class HybridMethodologyResult/);
    for (const field of ["agile_practices_and_activities", "waterfall_practices_and_phases", "spiral_risk_analysis_appropriate", "review_and_approval_checkpoints", "testing_and_integration_strategy", "change_management_strategy", "risk_identification_and_mitigation"]) assert.ok(aiSchemas.includes(field));
    assert.match(aiSchemas, /Spiral cycles must be omitted/);
    assert.match(aiService, /Do not force any practice into the plan/);
});
