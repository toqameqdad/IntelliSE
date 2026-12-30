(function (root, factory) {
    const exporter = factory();
    if (typeof module === "object" && module.exports) module.exports = exporter;
    if (root) root.IntelliSEDiagramExport = exporter;
})(typeof window === "undefined" ? globalThis : window, function () {
    "use strict";

    const encoder = new TextEncoder();

    function concatBytes(parts) {
        const size = parts.reduce((total, part) => total + part.length, 0);
        const output = new Uint8Array(size);
        let offset = 0;
        for (const part of parts) {
            output.set(part, offset);
            offset += part.length;
        }
        return output;
    }

    function buildImagePdf(imageBytes, imageWidth, imageHeight) {
        const landscape = imageWidth > imageHeight;
        const pageWidth = landscape ? 842 : 595;
        const pageHeight = landscape ? 595 : 842;
        const margin = 36;
        const scale = Math.min((pageWidth - margin * 2) / imageWidth, (pageHeight - margin * 2) / imageHeight);
        const drawnWidth = imageWidth * scale;
        const drawnHeight = imageHeight * scale;
        const x = (pageWidth - drawnWidth) / 2;
        const y = (pageHeight - drawnHeight) / 2;
        const content = encoder.encode(`q\n${drawnWidth.toFixed(2)} 0 0 ${drawnHeight.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Diagram Do\nQ\n`);
        const imageHeader = encoder.encode(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n`);
        const imageObject = concatBytes([imageHeader, imageBytes, encoder.encode("\nendstream\nendobj\n")]);
        const objects = [
            encoder.encode("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"),
            encoder.encode("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"),
            encoder.encode(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Diagram 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`),
            imageObject,
            concatBytes([encoder.encode(`5 0 obj\n<< /Length ${content.length} >>\nstream\n`), content, encoder.encode("endstream\nendobj\n")])
        ];
        const chunks = [encoder.encode("%PDF-1.4\n")];
        const offsets = [0];
        let offset = chunks[0].length;
        for (const object of objects) {
            offsets.push(offset);
            chunks.push(object);
            offset += object.length;
        }
        const xrefOffset = offset;
        const xref = ["xref", `0 ${objects.length + 1}`, "0000000000 65535 f "];
        for (let index = 1; index < offsets.length; index++) xref.push(`${String(offsets[index]).padStart(10, "0")} 00000 n `);
        chunks.push(encoder.encode(`${xref.join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
        return concatBytes(chunks);
    }

    function getExportDimensions(viewBox, options = {}) {
        const values = String(viewBox || "0 0 800 480").trim().split(/[ ,]+/).map(Number);
        const [, , viewWidth, viewHeight] = values;
        if (![viewWidth, viewHeight].every(value => Number.isFinite(value) && value > 0)) throw new Error("The diagram dimensions are invalid.");
        const maxPixels = options.maxPixels || 4200;
        const maxScale = options.maxScale || 3;
        const ratio = Math.min(maxScale, maxPixels / Math.max(viewWidth, viewHeight));
        return { width: Math.max(1, Math.round(viewWidth * ratio)), height: Math.max(1, Math.round(viewHeight * ratio)), ratio };
    }

    async function createCanvas(svg, options = {}) {
        if (!svg) throw new Error("The diagram is not available for export.");
        const clone = svg.cloneNode(true);
        if (clone.hasAttribute("data-fit-view-box")) clone.setAttribute("viewBox", clone.getAttribute("data-fit-view-box"));
        const dimensions = getExportDimensions(clone.getAttribute("viewBox"), options);
        const { width, height } = dimensions;
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("width", String(width));
        clone.setAttribute("height", String(height));
        // SVG is rendered as a standalone image during export, so page-level
        // typography does not cascade into it. Keep the canvas typography in
        // the exported PNG and PDF by setting the font on the SVG root.
        clone.setAttribute("font-family", 'Inter, "Segoe UI", Arial, sans-serif');
        clone.style.width = `${width}px`;
        clone.style.height = `${height}px`;
        const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        try {
            const image = new Image();
            await new Promise((resolve, reject) => {
                image.onload = resolve;
                image.onerror = () => reject(new Error("Unable to render the diagram for export."));
                image.src = url;
            });
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d", { alpha: false });
            if (!context) throw new Error("Canvas export is unavailable in this browser.");
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, width, height);
            context.drawImage(image, 0, 0, width, height);
            return canvas;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function createPngBlob(svg) {
        const canvas = await createCanvas(svg);
        return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Unable to create the PNG file.")), "image/png"));
    }

    async function createPdfBlob(svg) {
        const canvas = await createCanvas(svg);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
        const imageBytes = Uint8Array.from(atob(dataUrl.split(",")[1]), character => character.charCodeAt(0));
        return new Blob([buildImagePdf(imageBytes, canvas.width, canvas.height)], { type: "application/pdf" });
    }

    function download(blob, filename) {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return { buildImagePdf, getExportDimensions, createCanvas, createPngBlob, createPdfBlob, download };
});
