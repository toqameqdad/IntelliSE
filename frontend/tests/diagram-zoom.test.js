const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zoom = require("../shared/utils/diagram-zoom.js");

const root = path.resolve(__dirname, "..");
const editor = fs.readFileSync(path.join(root, "pages/diagrams/diagrams.js"), "utf8");
const html = fs.readFileSync(path.join(root, "pages/diagrams/diagrams.html"), "utf8");

test("viewer viewBox helpers preserve center and cursor anchors while fitting the full diagram", () => {
    const bounds = { x: -100, y: 40, width: 800, height: 400 };
    const fit = zoom.getFitViewBox(bounds, 1000, 600, 12);
    assert.ok(fit.x <= bounds.x && fit.y <= bounds.y);
    assert.ok(fit.x + fit.width >= bounds.x + bounds.width);
    assert.ok(fit.y + fit.height >= bounds.y + bounds.height);
    const before = { x: 0, y: 0, width: 1000, height: 600 };
    const anchored = zoom.zoomViewBox(before, 1.2, 0.2, 0.7);
    assert.ok(Math.abs(before.x + before.width * 0.2 - anchored.x - anchored.width * 0.2) < 0.000001);
    assert.ok(Math.abs(before.y + before.height * 0.7 - anchored.y - anchored.height * 0.7) < 0.000001);
    const resized = zoom.getViewBoxForViewport(bounds, 1.6, 900, 520, { x: 220, y: 245 }, 12);
    assert.ok(Math.abs(resized.centerX - 220) < 0.001);
    assert.ok(Math.abs(resized.centerY - 245) < 0.001);
    assert.equal(resized.width / zoom.getFitViewBox(bounds, 900, 520, 12).width, 1 / 1.6);
});

class ClickTarget {
    constructor() { this.listeners = new Map(); }
    addEventListener(type, listener) {
        const listeners = this.listeners.get(type) || [];
        listeners.push(listener);
        this.listeners.set(type, listeners);
    }
    click() { for (const listener of this.listeners.get("click") || []) listener({ type: "click" }); }
}

test("actual diagram zoom click handlers scale the SVG and update the displayed percentage", () => {
    const zoomInButton = new ClickTarget();
    const zoomOutButton = new ClickTarget();
    const fitButton = new ClickTarget();
    const bounds = { x: -20, y: -30, width: 840, height: 620 };
    let currentZoom = 1;
    let percentage = "100%";
    let geometry = zoom.getViewportGeometry(bounds, currentZoom, 1000, 600);
    const controls = zoom.bindControls({
        zoomInButton,
        zoomOutButton,
        fitButton,
        initialZoom: currentZoom,
        onChange(nextZoom, previousZoom, mode) {
            currentZoom = nextZoom;
            geometry = zoom.getViewportGeometry(bounds, currentZoom, 1000, 600, mode);
            percentage = geometry.percentage;
        }
    });

    zoomInButton.click();
    assert.equal(controls.getZoom(), 1.2);
    assert.equal(percentage, "116%");
    assert.ok(Math.abs(geometry.width - (840 * 600 / 620 * 1.2)) < 0.01);
    assert.equal(geometry.height, 720);
    assert.equal(geometry.viewBox, "-20 -30 840 620");

    zoomOutButton.click();
    assert.equal(controls.getZoom(), 1);
    assert.equal(percentage, "97%");
    assert.ok(Math.abs(geometry.width - (840 * 600 / 620)) < 0.01);

    zoomOutButton.click();
    assert.equal(controls.getZoom(), 1 / 1.2);
    assert.equal(percentage, "81%");
    assert.ok(geometry.width < 1000);

    zoomInButton.click();
    zoomInButton.click();
    assert.equal(percentage, "116%");
    fitButton.click();
    assert.equal(controls.getZoom(), 1);
    assert.equal(percentage, "97%");
    assert.equal(geometry.viewBox, "-20 -30 840 620");
});

test("fit geometry uses the full canvas while preserving tall and wide diagram proportions", () => {
    const tall = zoom.getViewportGeometry({ x: -40, y: -120, width: 500, height: 1000 }, 1, 1000, 600);
    assert.equal(tall.height, 600);
    assert.equal(tall.width, 300);
    assert.equal(tall.viewBox, "-40 -120 500 1000");

    const tallZoomed = zoom.getViewportGeometry({ x: -40, y: -120, width: 500, height: 1000 }, 1.5, 1000, 600);
    assert.ok(Math.abs(tallZoomed.width - 450) < 0.001);
    assert.ok(Math.abs(tallZoomed.height - 900) < 0.001);
    assert.ok(tallZoomed.width < 1000, "a tall diagram must not create horizontal overflow when only height exceeds the viewport");

    const wide = zoom.getViewportGeometry({ x: 0, y: 0, width: 1600, height: 500 }, 1, 1000, 600);
    assert.equal(wide.width, 1000);
    assert.equal(wide.height, 312.5);
    const wideZoomed = zoom.getViewportGeometry({ x: 0, y: 0, width: 1600, height: 500 }, 1.5, 1000, 600);
    assert.equal(wideZoomed.width, 1500);
    assert.equal(wideZoomed.height, 468.75);

    const small = zoom.getViewportGeometry({ x: 10, y: 20, width: 200, height: 120 }, 1, 1200, 800);
    assert.equal(small.width, 1200);
    assert.equal(small.height, 720);
});

test("Fit Width keeps long activity diagrams readable and scrollable while Fit All gives a complete overview", () => {
    const longActivity = { x: -80, y: -40, width: 440, height: 1800 };
    const widthView = zoom.getViewportGeometry(longActivity, 1, 1000, 600, "width");
    assert.ok(Math.abs(widthView.width - 1000) < 0.001);
    assert.ok(widthView.height > 600, "Fit Width should allow vertical scrolling");
    assert.equal(widthView.percentage, "227%");

    const allView = zoom.getViewportGeometry(longActivity, 1, 1000, 600, "all");
    assert.ok(Math.abs(allView.width - 146.66666666666666) < 0.001);
    assert.equal(allView.height, 600);
    assert.ok(allView.width < widthView.width);

    const compact = { x: 0, y: 0, width: 700, height: 400 };
    assert.equal(zoom.getPreferredViewMode(longActivity, 1000, 600, "activity"), "width");
    assert.equal(zoom.getPreferredViewMode(compact, 1000, 600, "activity"), "all");
    assert.equal(zoom.getPreferredViewMode(longActivity, 1000, 600, "context"), "all");
});

test("zoom stays relative to either view mode and browser resize preserves the chosen zoom factor", () => {
    const zoomInButton = new ClickTarget();
    const zoomOutButton = new ClickTarget();
    const fitWidthButton = new ClickTarget();
    const fitAllButton = new ClickTarget();
    const updates = [];
    const controls = zoom.bindControls({
        zoomInButton,
        zoomOutButton,
        fitWidthButton,
        fitAllButton,
        initialMode: "width",
        onChange(value, previous, mode) { updates.push({ value, previous, mode }); }
    });
    zoomInButton.click();
    assert.equal(controls.getZoom(), 1.2);
    assert.equal(controls.getMode(), "width");
    const resized = zoom.getViewportGeometry({ x: 0, y: 0, width: 500, height: 1400 }, controls.getZoom(), 768, 460, controls.getMode());
    assert.equal(resized.zoomFactor, 1.2);
    assert.equal(resized.width, 921.6);
    fitAllButton.click();
    assert.equal(controls.getMode(), "all");
    assert.equal(controls.getZoom(), 1);
    fitWidthButton.click();
    assert.equal(controls.getMode(), "width");
    assert.equal(controls.getZoom(), 1);
    assert.deepEqual(updates.map(update => update.mode), ["width", "all", "width"]);
});

test("the project editor binds its real zoom buttons to scrollable viewport rendering", () => {
    assert.match(html, /diagram-zoom\.js/);
    assert.match(editor, /diagramZoomControls\.bindControls\(/);
    assert.match(editor, /onChange: \(zoom, previousZoom, mode, previousMode\) => \{/);
    assert.match(editor, /renderDiagram\(diagramData\)/);
    assert.match(editor, /getViewportGeometry\(bounds, diagramZoom, viewportWidth, viewportHeight, diagramViewMode\)/);
    assert.match(editor, /canvas\.scrollLeft = Math\.max/);
    assert.match(editor, /canvas\.scrollTop = Math\.max/);
    assert.match(editor, /svg\.style\.margin = "auto"/);
    assert.match(editor, /oldPaddingLeft/);
    assert.match(editor, /new ResizeObserver/);
    assert.match(editor, /canvasObserver\.observe\(\$\("diagramCanvas"\)\)/);
    assert.match(editor, /if \(String\(edge\.label \|\| ""\)\.trim\(\)\)/);
    assert.match(editor, /diagramZoomControls\.getPreferredViewMode\(bounds, viewportWidth, viewportHeight, type\)/);
    assert.match(editor, /getViewportGeometry\(bounds, diagramZoom, viewportWidth, viewportHeight, diagramViewMode\)/);
    assert.match(editor, /else if \(oldSvg\)/);
    assert.match(editor, /diagramViewMode = "auto"/);
    assert.match(editor, /resetCanvasOnRender = true/);
    assert.doesNotMatch(editor.slice(editor.indexOf("diagramZoomControls.bindControls"), editor.indexOf("const fixtureType =")), /saveDiagram\(|api\.request\(/);
});

test("diagram toolbar keeps every editor control grouped and the responsive canvas defined", () => {
    assert.match(html, /role="toolbar" aria-label="Diagram editing tools"/);
    assert.match(html, /role="group" aria-label="Diagram editing"/);
    assert.match(html, /role="group" aria-label="Canvas zoom controls"/);
    for (const id of ["addElementButton", "addRelationshipButton", "editElementButton", "deleteElementButton", "diagramZoomOut", "diagramZoomIn", "diagramZoomWidth", "diagramZoomFit"]) {
        assert.match(html, new RegExp(`id="${id}"`));
    }
    assert.match(html, /title="Add a diagram element"/);
    assert.match(html, /title="Scale to the canvas width and scroll vertically as needed"/);
    assert.match(html, /title="Show the complete diagram within the canvas"/);
    const styles = fs.readFileSync(path.join(root, "pages/diagrams/diagrams.css"), "utf8");
    assert.match(styles, /@media \(max-width: 620px\)/);
    assert.match(styles, /height: clamp\(440px, calc\(100vh - 365px\), 820px\)/);
    assert.match(styles, /scrollbar-gutter: stable/);
    assert.match(html, /id="diagramZoomWidth"[^>]*aria-pressed="false">Fit width/);
    assert.match(html, /id="diagramZoomFit"[^>]*aria-pressed="true">Fit all/);
});
