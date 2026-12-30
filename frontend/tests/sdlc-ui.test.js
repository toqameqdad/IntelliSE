import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../pages/sdlc/sdlc.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../pages/sdlc/sdlc.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../pages/sdlc/sdlc.css", import.meta.url), "utf8");

test("SDLC page loads its scoped professional workspace styles", () => {
  assert.match(page, /href="\/pages\/sdlc\/sdlc\.css"/);
  assert.match(styles, /\.sdlc-page \.sdlc-card[\s\S]*background: #fff !important/);
  assert.match(styles, /@media \(max-width: 760px\)/);
});

test("timeline rows and week markers are generated from current phase data", () => {
  assert.match(script, /sdlcData\.phases\.forEach\(phase =>/);
  assert.match(script, /const markerStep = Math\.max\(1, Math\.ceil\(total \/ 12\)\)/);
  assert.match(script, /elapsed \/ total \* 100/);
  assert.match(script, /duration \/ total \* 100/);
});

test("phase editors use native accessible disclosures and retain all editable fields", () => {
  assert.match(script, /createElement\("details", "sdlc-phase-card"\)/);
  assert.match(script, /createElement\("summary", "sdlc-phase-header"\)/);
  for (const field of ["objectives", "activities", "deliverables"]) {
    assert.match(script, new RegExp(`createContentField\\(\\s*index,\\s*"${field}"`));
  }
  assert.match(script, /createDurationField\(index\)/);
  assert.match(script, /expandedIndexes\.has\(index\)/);
  assert.match(styles, /\.sdlc-phase-card\[open\] \.sdlc-phase-header/);
  assert.match(styles, /\.sdlc-phase-header:focus-visible/);
});

test("phase editor fields use a balanced desktop, tablet, and mobile layout", () => {
  assert.match(styles, /\.sdlc-phase-body > \.sdlc-phase-field:nth-child\(1\)[\s\S]*grid-column: span 6/);
  assert.match(styles, /\.sdlc-phase-body > \.sdlc-phase-field:nth-child\(3\) \{ grid-column: span 8/);
  assert.match(styles, /\.sdlc-phase-body > \.sdlc-phase-field:nth-child\(4\) \{ grid-column: span 4/);
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /@media \(max-width: 560px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(styles, /textarea:focus[\s\S]*box-shadow: 0 0 0 3px/);
});

test("phase editing and duration redistribution keep existing persistence and total rules", () => {
  assert.match(script, /sdlcData\.phases\[phaseIndex\]\[field\][\s\S]*saveSdlc\(\)/);
  assert.match(script, /input\.addEventListener\("change", \(\) => \{\s*redistributeDuration\(/);
  assert.match(script, /if \(\s*total !== sdlcData\.totalDurationWeeks\s*\)/);
  assert.match(script, /container\.replaceChildren\(\)/);
});
