import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../pages/workspace/workspace.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../pages/workspace/workspace.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../pages/workspace/workspace.css", import.meta.url), "utf8");

test("Project Outputs exposes loading, locked, and error states instead of leaving the content area blank", () => {
  assert.match(html, /id="workspaceLoadingSection"/);
  assert.match(html, /id="workspaceLockedSection"/);
  assert.match(html, /id="workspaceErrorSection"/);
  assert.match(script, /Project context could not be loaded/);
  assert.match(script, /workspaceLockedReason/);
});

test("approved deliverables render from approved output records and their supported formats", () => {
  assert.match(html, /id="workspaceDeliverablesGrid"/);
  assert.match(script, /outputs\.filter\(output => approvedOutputs\[output\.id\]\)/);
  assert.match(script, /output\.formats\.forEach\(format =>/);
  assert.match(script, /workspaceApprovedCount/);
  assert.doesNotMatch(html, /downloadFullProjectButton/);
});

test("workspace downloads use the SRS export API and existing diagram exporter", () => {
  assert.match(script, /\/srs\/export\/\$\{format\}/);
  assert.match(script, /exporter\.createPngBlob\(svg\)/);
  assert.match(script, /exporter\.createPdfBlob\(svg\)/);
  assert.match(script, /JSON\.stringify\(approval, null, 2\)/);
});

test("Project Outputs layout adapts for narrow screens", () => {
  assert.match(html, /workspace\.css/);
  assert.match(styles, /@media \(max-width: 760px\)/);
  assert.match(styles, /workspace-deliverables-grid/);
});
