const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const html = fs.readFileSync(path.join(root, "frontend/pages/requirements/requirements-analysis.html"), "utf8");
const script = fs.readFileSync(path.join(root, "frontend/pages/requirements/requirements-analysis.js"), "utf8");
const controller = fs.readFileSync(path.join(root, "backend/src/IntelliSE.API/Controllers/RequirementsController.cs"), "utf8");

test("approved requirements expose a Continue to SRS link bound to the persisted version", () => {
    assert.match(html, /id="continueToSrsButton"[\s\S]*Continue to SRS/);
    assert.match(script, /continueToSrs\.hidden = !isApproved\(\) \|\| !latestApprovedVersionId/);
    assert.match(script, /projectUrl\(window\.IntelliSERoutes\.srs, projectId\).*requirementsVersionId=/);
    assert.match(script, /latestApprovedVersionId = result\.latestApprovedVersionId/);
    assert.match(script, /const result = await window\.IntelliSEApi\.request\(`\$\{endpoint\}\/approve`[\s\S]*?updateFrom\(result\)/);
    assert.match(script, /!isApproved\(\) \|\| !latestApprovedVersionId/);
    assert.match(controller, /latestApprovedVersionId = latestVersion\?\.Id/);
});
