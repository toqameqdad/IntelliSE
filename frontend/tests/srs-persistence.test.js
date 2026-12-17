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
    assert.match(script, /api\.request\(endpoint\)/);
    assert.match(script, /\/generate/);
    assert.match(script, /\/draft/);
    assert.match(script, /\/approve/);
    assert.match(script, /\/versions/);
    assert.match(script, /requirementsApproved/);
    assert.doesNotMatch(script, /selectedIntelliSEProject|approvedRequirements_.*getStoredData/);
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
    assert.match(script, /api\.request\(endpoint\)/);
    assert.match(script, /updateCompatibilityCache/);
    assert.match(script, /localStorage\.setItem\(`srsDraft_\$\{id\}`/);
    assert.match(api, /credentials:\s*"include"/);
    assert.match(api, /X-CSRF-TOKEN/);
});
