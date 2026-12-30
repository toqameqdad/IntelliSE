const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
function loadRoutes() {
  const window = {};
  vm.runInNewContext(read("shared/utils/routes.js"), { window, URLSearchParams, TypeError, Number, String });
  return window.IntelliSERoutes;
}

test("Account Settings, Approvals, and Exports navigation targets existing pages", () => {
  const routes = loadRoutes();
  for (const [route, file] of [[routes.account, "pages/account/account-settings.html"], [routes.approvals, "pages/approvals/approvals.html"], [routes.exports, "pages/exports/exports.html"]]) {
    assert.ok(fs.existsSync(path.join(root, file)), `${file} exists`);
    assert.equal(route, `/${file}`);
  }
  const app = read("shared/app.js");
  assert.match(app, /sidebar-account[^\n]*window\.IntelliSERoutes\.account/);
  assert.match(app, /topbar\.innerHTML = `[^`]*window\.IntelliSERoutes\.account/);
  assert.match(read("pages/account/account-settings.js"), /window\.IntelliSERoutes\.dashboard/);
});

test("project and stage links retain projectId and reject missing or invalid routes", () => {
  const routes = loadRoutes();
  assert.equal(routes.projectUrl(routes.requirements, 31), `${routes.requirements}?projectId=31`);
  assert.equal(routes.projectUrl(routes.workspace, "42"), `${routes.workspace}?projectId=42`);
  assert.equal(routes.projectUrl(routes.account, 7), `${routes.account}?projectId=7`);
  for (const page of [undefined, null, "undefined", "/pages/account/undefined", "/pages/account/null", "/not-a-page.html"]) {
    assert.throws(() => routes.projectUrl(page, 31), /valid IntelliSE page route/);
  }
  for (const id of [undefined, null, "undefined", "null", 0, -2, "4x"]) {
    assert.throws(() => routes.projectUrl(routes.requirements, id), /valid project ID/);
  }
  const approvals = read("pages/approvals/approvals.js");
  const exportsPage = read("pages/exports/exports.js");
  assert.match(approvals, /IntelliSERoutes\.projectUrl\(r\.url,\s*r\.projectId\)/);
  assert.match(exportsPage, /IntelliSERoutes\.projectUrl\(window\.IntelliSERoutes\.workspace,x\.projectId\)/);
});

test("direct .html and extensionless workflow routes remain recognized and project-safe", () => {
  const routes = loadRoutes();
  for (const path of [routes.requirements, routes.requirements.replace(/\.html$/i, ""), routes.srs, routes.srs.replace(/\.html$/i, ""), routes.architecture, routes.architecture.replace(/\.html$/i, ""), routes.diagrams, routes.diagrams.replace(/\.html$/i, ""), routes.methodology, routes.methodology.replace(/\.html$/i, ""), routes.sdlc, routes.sdlc.replace(/\.html$/i, "")]) {
    assert.equal(routes.isWorkflowPage(path), true, path);
  }
  assert.equal(routes.isWorkspacePage(routes.workspace), true);
  assert.equal(routes.isWorkspacePage(routes.workspace.replace(/\.html$/i, "")), true);
  for (const page of ["pages/account/account-settings.html", "pages/approvals/approvals.html", "pages/exports/exports.html"]) {
    const html = read(page);
    assert.match(html, /shared\/utils\/routes\.js/);
  }
});
