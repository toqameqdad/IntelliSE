const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, "frontend/shared/utils/markdown.js"), "utf8"), { window });

test("shared SRS Markdown renders headings, paragraphs, emphasis, lists, and tables", () => {
    const html = window.IntelliSEMarkdown.render("# Overview\nA **clear** _approved_ *document* with `code`.\n\n- First\n- Second\n\n1. One\n2. Two\n\n| Field | Value |\n| --- | --- |\n| Version | 2 |");
    assert.match(html, /<h1>Overview<\/h1>/);
    assert.match(html, /<strong>clear<\/strong>/);
    assert.match(html, /<em>approved<\/em>/);
    assert.match(html, /<ul>[\s\S]*<\/ul>/);
    assert.match(html, /<ol>[\s\S]*<\/ol>/);
    assert.match(html, /<th scope="col">Field<\/th>/);
    assert.match(html, /<td>Version<\/td>/);
});

test("shared SRS Markdown escapes raw HTML and script payloads", () => {
    const html = window.IntelliSEMarkdown.render("<script>alert(1)</script> **<img src=x onerror=alert(2)>**");
    assert.doesNotMatch(html, /<script>|<img\b/i);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /&lt;img/);
});

test("shared Markdown keeps fenced code literal inside a dedicated scrollable block", () => {
    const html = window.IntelliSEMarkdown.render("## Implementation\n\n```js\nconst value = '<script>';\n```\n\nA **readable** paragraph.");
    assert.match(html, /<h2>Implementation<\/h2>/);
    assert.match(html, /<pre class=\"markdown-code-scroll\"><code class=\"language-js\">/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /<p>A <strong>readable<\/strong> paragraph\.<\/p>/);
});
