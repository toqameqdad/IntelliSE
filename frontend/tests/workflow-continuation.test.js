const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("continuation actions use the shared responsive workflow action styling", () => {
    const css = read("shared/styles/app.css");
    assert.match(css, /\.workflow-continue\[hidden\]\s*\{\s*display:\s*none/);
    assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.workflow-continue\s*\{[^}]*flex-direction:\s*column/);
});

test("Methodology continues to the project-scoped SDLC stage only after approval", () => {
    const script = read("pages/methodology/methodology.js");
    const continuation = script.slice(script.indexOf("function continueToSDLC()"), script.indexOf("function approveMethodology()"));
    assert.match(continuation, /!dependenciesAreValid\(\)[\s\S]*?!isApproved\(\)/);
    assert.match(continuation, /projectUrl\(\s*window\.IntelliSERoutes\.sdlc,\s*projectId\s*\)/);
});

test("SDLC continues to Workspace with its project ID after approval", () => {
    const script = read("pages/sdlc/sdlc.js");
    const continuation = script.slice(script.indexOf("function continueToWorkspace()"), script.indexOf("function approveSdlc()"));
    assert.match(continuation, /!dependenciesAreValid\(\)[\s\S]*?!isApproved\(\)/);
    assert.match(continuation, /projectUrl\([\s\S]*?IntelliSERoutes\.workspace,[\s\S]*?projectId/);
});
