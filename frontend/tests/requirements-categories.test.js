const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const html = fs.readFileSync(path.join(root, "frontend/pages/requirements/requirements-analysis.html"), "utf8");
const script = fs.readFileSync(path.join(root, "frontend/pages/requirements/requirements-analysis.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "frontend/shared/styles/app.css"), "utf8");

test("both category cards show dynamically populated counts and Functional starts selected", () => {
    assert.match(html, /data-requirements-category="Functional"[^>]*aria-pressed="true"/);
    assert.match(html, /data-requirements-category="Non-Functional"[^>]*aria-pressed="false"/);
    assert.match(script, /requirements\.filter\(r => r\.type === "Functional"\)\.length/);
    assert.match(script, /requirements\.filter\(r => r\.type === "Non-Functional"\)\.length/);
    assert.match(script, /functionalCardCount/);
    assert.match(script, /nonFunctionalCardCount/);
});

test("category switching changes visible panel state without an API request", () => {
    assert.match(html, /data-requirements-panel="Functional"/);
    assert.match(html, /data-requirements-panel="Non-Functional" hidden/);
    assert.match(script, /selectedCategory = button\.dataset\.requirementsCategory;\s*render\(\);/);
    assert.match(script, /panel\.hidden = panel\.dataset\.requirementsPanel !== selectedCategory/);
    assert.doesNotMatch(script, /addEventListener\("click",\s*async\s*\(\)\s*=>\s*\{[^}]*requirements-category/i);
});

test("only the selected category is rendered as visible, and Add uses its own category", () => {
    assert.match(script, /listF\.innerHTML = functional\.length/);
    assert.match(script, /listN\.innerHTML = nonfunctional\.length/);
    assert.match(script, /addFunctionalRequirementButton"\)\.addEventListener\("click", \(\) => openEditor\("Functional"\)\)/);
    assert.match(script, /addNonFunctionalRequirementButton"\)\.addEventListener\("click", \(\) => openEditor\("Non-Functional"\)\)/);
    assert.match(script, /requirementType"\)\.value = row\?\.type \|\| type/);
});

test("editing and deleting continue to use the existing requirement endpoints", () => {
    assert.match(script, /edit-requirement[\s\S]*openEditor\(null, requirements\.find\(r => r\.id === Number\(edit\.dataset\.id\)\)\)/);
    assert.match(script, /delete-requirement[\s\S]*method: "DELETE"[\s\S]*await refresh\(\)/);
    assert.match(script, /editingId \? "PUT" : "POST"/);
    assert.match(script, /editingId \? `\$\{endpoint\}\/\$\{editingId\}` : endpoint/);
});

test("search filters both requirement categories locally without changing the underlying collection", () => {
    assert.match(html, /id="requirementSearch" type="search"/);
    assert.doesNotMatch(html, /requirementTypeFilter|All types|for="requirementTypeFilter"/);
    assert.doesNotMatch(script, /requirementTypeFilter/);
    assert.doesNotMatch(fs.readFileSync(path.join(root, "frontend/shared/styles/app.css"), "utf8"), /#requirementTypeFilter/);
    assert.match(script, /const filtered = requirements\.filter\(matches\)/);
    assert.match(script, /requirementSearch"\)\.addEventListener\("input", render\)/);
    assert.match(script, /const functional = filtered\.filter\(r => r\.type === "Functional"\)/);
    assert.match(script, /nonfunctional = filtered\.filter\(r => r\.type === "Non-Functional"\)/);
    assert.match(script, /const matches = r => \{[\s\S]*requirementCode, r\.description, r\.source, r\.rationale/);
    assert.match(script, /requirements = result\.requirements \|\| \[\]/);
});

test("search label and input remain aligned to the English LTR start", () => {
    assert.match(styles, /\.analysis-page \.requirements-tools\.requirements-search-tools\s*\{[^}]*display:\s*grid;[^}]*justify-items:\s*start/);
    assert.match(styles, /\.analysis-page \.requirements-search-tools label\[for="requirementSearch"\]\s*\{[^}]*justify-self:\s*start;[^}]*text-align:\s*left/);
    assert.match(styles, /\.analysis-page #requirementSearch\s*\{[^}]*justify-self:\s*start/);
    assert.doesNotMatch(styles, /\.locale-ar|direction:\s*rtl/i);
});

test("draft, approval, and history requests retain the complete server-side project workflow", () => {
    assert.match(script, /requirements = result\.requirements \|\| \[\]/);
    assert.match(script, /\$\{endpoint\}\/save[\s\S]*method: "POST", body: "\{\}"/);
    assert.match(script, /\$\{endpoint\}\/approve[\s\S]*method: "POST", body: "\{\}"/);
    assert.match(script, /\$\{endpoint\}\/versions/);
    assert.match(script, /\$\{endpoint\}\/analyze/);
    assert.doesNotMatch(script, /selectedCategory[^\n]*body|body[^\n]*selectedCategory/);
});

test("approved requirements use the persisted baseline result across downstream workflow states", () => {
    assert.match(script, /requirementsApproved = result\.requirementsApproved === true/);
    assert.match(script, /const isApproved = \(\) => requirementsApproved/);
    assert.match(script, /Approved · Version \$\{latestApprovedVersionNumber\}/);
    assert.match(script, /Draft · Last approved Version \$\{latestApprovedVersionNumber\}/);
    assert.doesNotMatch(script, /const isApproved = \(\) => state === "RequirementsApproved"/);
});

test("category labels and descriptions are plain English page content", () => {
    for (const english of ["Requirements Categories", "Functional Requirements", "Non-Functional Requirements", "Choose a category to review and manage its requirements.", "Features and services that the system should provide.", "Quality attributes and system constraints.", "requirements"]) {
        assert.ok(html.includes(english), `missing English UI text ${english}`);
    }
    assert.doesNotMatch(script, /IntelliSELocale|\bt\(/);
    assert.match(script, /selectedCategory = "Functional"/);
});

test("counted headings and dynamically rendered labels use English UI text", () => {
    assert.match(html, /<h3><span>Functional Requirements<\/span> \(<span id="functionalCount">/);
    assert.match(html, /<h3><span>Non-Functional Requirements<\/span> \(<span id="nonFunctionalCount">/);
    assert.match(html, /id="selectedCategoryNumber"/);
    assert.match(script, /<strong>Source<\/strong>/);
    assert.match(script, /<strong>Rationale<\/strong>/);
    assert.match(script, /No Functional Requirements Yet/);
    assert.match(script, /No Non-Functional Requirements Yet/);
    assert.match(script, /requirementDialogTitle"\)\.textContent = row \? "Edit Requirement" : "Add Requirement"/);
    assert.match(script, /feasibility-badge/);
    assert.match(script, /r\.feasibilityReason/);
    assert.match(html, /id="requirementFeasibility"/);
    assert.match(html, /id="requirementFeasibilityReason"/);
    assert.match(script, /data-user-content/);
    assert.match(script, /requirement-description" dir="auto">\$\{esc\(r\.description\)\}/);
});

test("requirement card IDs stay LTR while descriptions, rationale, and source use automatic text direction", () => {
    assert.match(script, /class="requirement-id" dir="ltr"/);
    assert.match(script, /class="requirement-description" dir="auto"/);
    assert.match(script, /class="requirement-source"[\s\S]*data-user-content dir="auto"/);
    assert.match(script, /class="requirement-rationale"[\s\S]*data-user-content dir="auto"/);
    assert.match(html, /id="requirementDescription"\s+dir="auto"/);
    assert.match(html, /id="requirementSource"\s+dir="auto"/);
    assert.match(html, /id="requirementRationale"\s+dir="auto"/);
    assert.match(styles, /\.analysis-page \.requirement-id\s*\{[^}]*direction:\s*ltr;[^}]*unicode-bidi:\s*isolate/);
    assert.match(styles, /\.analysis-page \.requirement-description,[\s\S]*\.analysis-page \.requirement-source \[data-user-content\],[\s\S]*\.analysis-page \.requirement-rationale \[data-user-content\]\s*\{\s*unicode-bidi:\s*plaintext/);
});
