const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const html = fs.readFileSync(path.join(root, "frontend/pages/srs/srs.html"), "utf8");
const script = fs.readFileSync(path.join(root, "frontend/pages/srs/srs.js"), "utf8");
const api = fs.readFileSync(path.join(root, "frontend/shared/services/api-client.js"), "utf8");

test("SRS reads approved requirements and draft state through the authenticated project API", () => {
    assert.match(script, /window\.IntelliSEApi/);
    assert.match(script, /requirementsUrl/);
    assert.match(script, /requirementsVersionId=\"\s*\+\s*encodeURIComponent\(requestedRequirementsVersionId\)/);
    assert.match(script, /api\.request\(requirementsUrl\)/);
    assert.match(script, /result\.requirementsVersionId\) !== requestedRequirementsVersionId/);
    assert.match(script, /result\.requirementsApproved === true/);
    assert.match(script, /requirementsSummary\.hidden = true/);
    assert.match(script, /\/generate/);
    assert.match(script, /\/draft/);
    assert.match(script, /\/approve/);
    assert.match(script, /\/versions/);
    assert.match(script, /requirementsApproved/);
    assert.doesNotMatch(script, /selectedIntelliSEProject|approvedRequirements_.*getStoredData/);
});

test("SRS hides counts while loading and reports invalid approved snapshots explicitly", () => {
    assert.match(html, /id="approvedRequirementsSummary"[^>]*hidden/);
    assert.match(script, /The approved requirements snapshot is empty or unavailable/);
    assert.match(script, /Unable to verify requirements/);
    assert.match(script, /retrySrsButton"\)\.addEventListener\("click", load\)/);
});

test("SRS editor persists drafts, recovers saved content, and exposes inline approval review", () => {
    assert.match(script, /setTimeout\(persistDraft, 750\)/);
    assert.match(html, /Save Draft/);
    assert.match(script, /result\.draft/);
    assert.match(html, /id="srsApprovalConfirm"/);
    assert.match(html, /id="srsHistoryPanel"/);
    assert.doesNotMatch(html, /<dialog\b/i);
});

test("SRS workflow keeps browser storage as a downstream compatibility cache only", () => {
    assert.match(script, /api\.request\(requirementsUrl\)/);
    assert.match(script, /updateCompatibilityCache/);
    assert.match(script, /localStorage\.setItem\(`srsDraft_\$\{id\}`/);
    assert.match(api, /credentials:\s*"include"/);
    assert.match(api, /X-CSRF-TOKEN/);
});

test("SRS offers Preview and Edit while keeping formatted rendering safe", () => {
    assert.match(html, /id="srsPreviewModeButton"[\s\S]*>Preview<\/button>/);
    assert.match(html, /id="srsEditModeButton"[\s\S]*>Edit<\/button>/);
    assert.match(html, /id="srsPreviewPanel"/);
    assert.match(script, /window\.IntelliSEMarkdown\.render\(markdown\)/);
    assert.match(html, /shared\/utils\/markdown\.js/);
    assert.match(script, /renderPreview\(\);\s*setViewMode\("preview"\)/);
    assert.match(script, /state\.viewMode === "preview"/);
    assert.match(script, /\$\("srsEditModeButton"\)\.disabled = state\.approved/);
    assert.match(script, /editor\.readOnly = state\.approved/);
});

test("manual draft saves use IntelliSE toast feedback without autosave success toasts", () => {
    assert.match(script, /persistDraft\(manual = false\)/);
    assert.match(script, /if \(manual\) window\.IntelliSEFeedback\?\.showToast\("SRS draft saved successfully\.", "success"\)/);
    assert.match(script, /showToast\(error\.message \|\| "Unable to save the SRS draft\.", "error"\)/);
    assert.match(script, /await persistDraft\(true\)/);
    assert.match(script, /state\.saving = true/);
    assert.match(script, /state\.approved \|\| !editor\.value\.trim\(\) \|\| state\.saving/);
});

test("SRS export section is responsive and retains PDF and Word actions", () => {
    assert.match(html, /Export Document/);
    assert.match(html, /id="exportSrsPdfButton"/);
    assert.match(html, /id="exportSrsDocxButton"/);
    assert.match(script, /fetch\(exportUrl,\s*\{/);
    assert.match(script, /const exportUrl = `\$\{api\.baseUrl\}\$\{endpoint\}\/export\/\$\{format\}\$\{versionQuery\}`/);
    assert.match(script, /credentials: "include"/);
    assert.match(script, /versionNumber=\$\{encodeURIComponent\(state\.approvedVersion\)\}/);
    assert.match(script, /response\.blob\(\)/);
    assert.match(script, /content-disposition/);
    assert.match(script, /exportPdf = \(\) => exportFile\("pdf"\)/);
    assert.match(script, /application\/pdf/);
    assert.match(script, /SRS PDF downloaded successfully\./);
    assert.match(script, /aria-busy/);
    assert.doesNotMatch(script, /window\.print\(|window\.open\(/);
    assert.match(fs.readFileSync(path.join(root, "frontend/shared/styles/app.css"), "utf8"), /\.srs-page \.srs-export-actions[\s\S]*grid-template-columns: repeat\(2/);
});
