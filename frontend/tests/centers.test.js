const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Approvals and Exports are reachable from authenticated app navigation", () => {
  const routes = read("shared/utils/routes.js");
  const app = read("shared/app.js");
  assert.match(routes, /approvals:\s*"\/pages\/approvals\/approvals\.html"/);
  assert.match(routes, /exports:\s*"\/pages\/exports\/exports\.html"/);
  assert.match(app, /\["✓", "Approvals", window\.IntelliSERoutes\.approvals\]/);
  assert.match(app, /\["⇩", "Exports", window\.IntelliSERoutes\.exports\]/);
});

test("Approvals summarize authenticated server workflows and label local workflow state", () => {
  const script = read("pages/approvals/approvals.js");
  for (const endpoint of ["${base}/requirements", "${base}/srs", "${base}/architecture"]) assert.ok(script.includes(endpoint), `missing ${endpoint}`);
  for (const stage of ["Requirements", "SRS", "Architecture", "Diagrams", "Development Methodology", "SDLC"]) assert.ok(script.includes(stage));
  assert.match(script, /draftIsApproved/);
  assert.match(script, /browser only/);
  assert.match(script, /window\.IntelliSERoutes\.requirements/);
});

test("Exports only list approved SRS and project-scoped approved diagrams", () => {
  const script = read("pages/exports/exports.js");
  assert.match(script, /d\.isApproved&&d\.latestApprovedVersion/);
  assert.match(script, /approvedDiagram_\$\{id\}_\$\{key\}/);
  assert.match(script, /srs\/export\/\$\{format\}/);
  assert.match(script, /application\/pdf/);
  assert.match(script, /wordprocessingml\.document/);
  assert.match(script, /PNG and PDF downloads are available in the project workspace/);
});

test("Both centers share responsive glass surfaces, filters, and accessible output metadata", () => {
  const styles = read("pages/approvals/center.css");
  const approvals = read("pages/approvals/approvals.html");
  const exportsPage = read("pages/exports/exports.html");
  assert.match(styles, /backdrop-filter:\s*blur/);
  assert.match(styles, /\.center-heading\s*\{[^}]*position:\s*static;[^}]*top:\s*auto;[^}]*z-index:\s*auto;/s);
  assert.match(styles, /@media \(max-width: 1050px\)/);
  assert.match(styles, /@media \(max-width: 600px\)/);
  assert.match(styles, /#approvalsTable tbody tr/);
  assert.match(approvals, /aria-label="Filter approvals"/);
  assert.match(approvals, /id="approvalSearch"/);
  assert.match(exportsPage, /id="exportsCount"/);
  assert.match(exportsPage, /aria-label="Storage information"/);
  assert.match(exportsPage, /aria-label="Filter exports"/);
});
