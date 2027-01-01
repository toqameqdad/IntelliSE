const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Create Project keeps the shared mountain canvas visible through its full page", () => {
    const html = read("pages/dashboard/create-project.html");
    const styles = read("shared/styles/app.css");

    assert.match(html, /<body class="create-project-route">/);
    assert.match(styles, /body:not\(\.auth-page\):not\(\.landing-page\)[\s\S]*?url\("\/assets\/images\/mountain-bg\.png"\) center \/ cover fixed no-repeat !important/);
    assert.match(styles, /body\.create-project-route\.app-page > main\.create-project-page\s*\{[^}]*background:\s*transparent !important;/);
    assert.match(styles, /\.project-form-card,[\s\S]*?background-color:\s*rgba\(255, 252, 255, 0\.4\)[\s\S]*?backdrop-filter:\s*blur\(11px\) saturate\(132%\)/);
    assert.match(styles, /body:not\(\.auth-page\):not\(\.landing-page\) :is\(input, textarea, select\)\s*\{[^}]*background-color:\s*rgba\(255, 255, 255, 0\.78\)/);
});
