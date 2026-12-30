const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("account settings explains permanent data removal and requires password-confirmed deletion", () => {
    const html = read("frontend/pages/account/account-settings.html");
    const script = read("frontend/pages/account/account-settings.js");
    assert.match(html, /Danger Zone/);
    assert.match(html, /Delete My Account/);
    assert.match(html, /permanently removes your projects and associated requirements, SRS documents, diagrams, methodology, SDLC, versions/);
    assert.match(html, /autocomplete="current-password" required/);
    assert.match(script, /request\("\/api\/auth\/me",\s*\{\s*method: "DELETE"/);
    assert.match(script, /currentPassword: \$\("deletePassword"\)\.value/);
    assert.match(script, /clearProfile\(\)/);
    assert.match(script, /location\.replace\(window\.IntelliSERoutes\.login\)/);
    assert.match(script, /submit\.disabled = true/);
});

test("account settings uses a responsive page-scoped design and keeps email immutable", () => {
    const html = read("frontend/pages/account/account-settings.html");
    const styles = read("frontend/pages/account/account-settings.css");
    assert.match(html, /account-settings\.css/);
    assert.match(html, /id="accountEmail" readonly/);
    assert.match(html, /id="emailHelper"/);
    assert.match(html, /aria-labelledby="deleteDialogTitle" aria-describedby="deleteDialogDescription"/);
    assert.match(styles, /\.account-settings-page \.account-profile-form \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(styles, /input:focus[\s\S]*box-shadow: 0 0 0 3px/);
    assert.match(styles, /input\[readonly\]/);
    assert.match(styles, /@media \(max-width: 700px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
    assert.match(styles, /account-delete-dialog \{[\s\S]*max-height: min\(88vh, 700px\)/);
});

test("admin users have a named confirmation dialog and deletion refreshes the list", () => {
    const html = read("frontend/pages/admin/admin-dashboard.html");
    const script = read("frontend/pages/admin/admin-dashboard.js");
    assert.match(html, /id="adminDeleteDialog"/);
    assert.match(html, /id="adminDeleteIdentity"/);
    assert.match(html, /This permanently deletes the account and its owned projects/);
    assert.match(script, /Delete User/);
    assert.match(script, /\$\{user\.fullName\} · \$\{user\.email\}/);
    assert.match(script, /`\/api\/admin\/users\/\$\{selectedForDeletion\.id\}`/);
    assert.match(script, /request\("\/api\/admin\/users"\)/);
    assert.match(script, /button\.disabled = true/);
});
