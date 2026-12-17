const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");

function listFiles(directory, predicate = () => true) {
    const files = [];
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) files.push(...listFiles(full, predicate));
        else if (predicate(full)) files.push(full);
    }
    return files;
}

test("application pages are permanently marked as English", () => {
    const pages = listFiles(path.join(root, "frontend"), file => file.endsWith(".html"));
    assert.ok(pages.length > 0);
    for (const page of pages) {
        assert.match(fs.readFileSync(page, "utf8"), /<html\b[^>]*\blang="en"/i, path.relative(root, page));
    }
});

test("frontend has no localization loader, language preference, or switcher", () => {
    const files = listFiles(path.join(root, "frontend"), file => /\.(?:html|js|css)$/.test(file) && !file.includes(`${path.sep}tests${path.sep}`));
    const localizationReferences = /localization\.js|IntelliSELocale|intelliSELanguage|intellise-language|locale-ar|locale-en|dir\s*=\s*["']rtl["']/i;
    for (const file of files) {
        assert.doesNotMatch(fs.readFileSync(file, "utf8"), localizationReferences, path.relative(root, file));
    }
});

test("page navigation does not read or propagate a language query parameter", () => {
    const files = listFiles(path.join(root, "frontend"), file => file.endsWith(".js") && !file.includes(`${path.sep}tests${path.sep}`));
    const languageQuery = /(?:searchParams|URLSearchParams)[^;\n]{0,120}(?:get|set)\(\s*["']lang["']/i;
    for (const file of files) {
        assert.doesNotMatch(fs.readFileSync(file, "utf8"), languageQuery, path.relative(root, file));
    }
});

test("application JavaScript contains no native browser dialog calls", () => {
    const files = listFiles(path.join(root, "frontend"), file => file.endsWith(".js") && !file.includes(`${path.sep}tests${path.sep}`));
    const dialogCalls = /\b(?:window\s*\.\s*)?(?:alert|confirm|prompt)\s*\(/;
    for (const file of files) {
        assert.doesNotMatch(fs.readFileSync(file, "utf8"), dialogCalls, path.relative(root, file));
    }
});
