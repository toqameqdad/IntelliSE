const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const exporter = require("../shared/utils/diagram-export.js");

const root = path.resolve(__dirname, "../..");
const diagrams = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.js"), "utf8");
const html = fs.readFileSync(path.join(root, "frontend/pages/diagrams/diagrams.html"), "utf8");

test("diagram PDF export builds a valid one-page PDF containing the complete rendered image", () => {
    const image = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = exporter.buildImagePdf(image, 1600, 900);
    const bytes = Buffer.from(pdf);
    const source = bytes.toString("latin1");
    assert.ok(source.startsWith("%PDF-1.4"));
    assert.match(source, /\/MediaBox \[0 0 842 595\]/);
    assert.match(source, /\/Count 1/);
    assert.match(source, /\/Subtype \/Image/);
    assert.match(source, /\/Filter \/DCTDecode/);
    assert.match(source, /\/Diagram Do/);
    const xrefOffset = Number(source.match(/startxref\n(\d+)/)?.[1]);
    assert.ok(Number.isInteger(xrefOffset));
    assert.equal(source.slice(xrefOffset, xrefOffset + 4), "xref");
    assert.ok(bytes.includes(0xff) && bytes.includes(0xd8));
});

test("PNG and PDF source dimensions preserve the fitted diagram aspect ratio at safe export sizes", () => {
    const tall = exporter.getExportDimensions("-20 -80 500 1600");
    assert.equal(tall.width, 1313);
    assert.equal(tall.height, 4200);
    assert.ok(Math.abs(tall.width / tall.height - 500 / 1600) < 0.001);

    const wide = exporter.getExportDimensions("0 0 1800 600");
    assert.equal(wide.width, 4200);
    assert.equal(wide.height, 1400);
    assert.ok(Math.abs(wide.width / wide.height - 3) < 0.001);

    const small = exporter.getExportDimensions("0 0 200 100");
    assert.deepEqual({ width: small.width, height: small.height }, { width: 600, height: 300 });
    assert.throws(() => exporter.getExportDimensions("0 0 0 20"), /dimensions are invalid/);
});

test("PNG and direct PDF downloads consume the adaptive rendered SVG and enable with diagram data", () => {
    assert.match(html, /shared\/utils\/diagram-export\.js/);
    assert.match(diagrams, /\$\("exportDiagramPngButton"\)\.disabled = !diagramData/);
    assert.match(diagrams, /\$\("exportDiagramPdfButton"\)\.disabled = !diagramData/);
    assert.match(diagrams, /querySelector\("svg"\)/);
    assert.match(diagrams, /diagramExport\.createPngBlob\(svg\)/);
    assert.match(diagrams, /diagramExport\.createPdfBlob\(svg\)/);
    assert.match(diagrams, /diagramExport\.download\(blob, exportFilename\(format\)\)/);
    assert.match(diagrams, /data-fit-view-box/);
    assert.match(exporter.createCanvas.toString(), /data-fit-view-box/);
    assert.match(exporter.createCanvas.toString(), /font-family/);
    assert.match(diagrams, /Preparing PDF/);
});

test("branch labels render above nodes and remain part of the exported full-bounds SVG", () => {
    const nodeLayer = diagrams.indexOf("/* Diagram Elements */");
    const labelLayer = diagrams.indexOf('data-diagram-label-layer');
    const appendLabels = diagrams.indexOf("svg.appendChild(labelLayer)");
    assert.ok(nodeLayer >= 0 && labelLayer > nodeLayer && appendLabels > labelLayer);
    assert.match(diagrams, /layout\.positionActivityBranchLabels\(/);
    assert.match(diagrams, /data-fit-view-box/);
    assert.match(diagrams, /function getDiagramBounds\(data\)[\s\S]*?const point = edge\.layoutLabel \|\| route\.labelPoint/);
    const exporterSource = fs.readFileSync(path.join(root, "frontend/shared/utils/diagram-export.js"), "utf8");
    assert.match(exporterSource, /svg\.cloneNode\(true\)/);
    assert.match(exporterSource, /data-fit-view-box/);
});
