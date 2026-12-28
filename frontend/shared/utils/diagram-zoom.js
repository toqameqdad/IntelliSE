(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.IntelliSEDiagramZoom = api;
})(typeof window === "undefined" ? globalThis : window, function () {
    function clamp(value, min = 0.4, max = 2.5) {
        return Math.max(min, Math.min(max, Number(value) || 1));
    }

    function bindControls({ zoomInButton, zoomOutButton, fitButton, fitWidthButton, fitAllButton, onChange, initialZoom = 1, initialMode = "all", step = 1.2 }) {
        let zoom = clamp(initialZoom);
        let mode = initialMode === "width" ? "width" : "all";
        const update = (value, nextMode = mode) => {
            const previous = zoom;
            const previousMode = mode;
            zoom = clamp(value);
            mode = nextMode === "width" ? "width" : "all";
            if (zoom !== previous || mode !== previousMode) onChange(zoom, previous, mode, previousMode);
        };
        zoomInButton.addEventListener("click", () => update(zoom * step));
        zoomOutButton.addEventListener("click", () => update(zoom / step));
        (fitWidthButton || fitButton)?.addEventListener("click", () => update(1, "width"));
        (fitAllButton || fitButton)?.addEventListener("click", () => update(1, "all"));
        return {
            getZoom: () => zoom,
            getMode: () => mode,
            setZoom: update,
            setMode(nextMode, notify = true) {
                if (notify) update(1, nextMode);
                else mode = nextMode === "width" ? "width" : "all";
            }
        };
    }

    function getViewportGeometry(bounds, zoom, width, height, mode = "all") {
        const scale = clamp(zoom);
        const viewportWidth = Math.max(1, Number(width) || 1);
        const viewportHeight = Math.max(1, Number(height) || 1);
        const contentWidth = Math.max(1, Number(bounds.width) || 1);
        const contentHeight = Math.max(1, Number(bounds.height) || 1);
        const fitWidthScale = viewportWidth / contentWidth;
        const fitAllScale = Math.min(fitWidthScale, viewportHeight / contentHeight);
        const fitScale = mode === "width" ? fitWidthScale : fitAllScale;
        const renderScale = fitScale * scale;
        return {
            viewBox: `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
            width: contentWidth * renderScale,
            height: contentHeight * renderScale,
            fitScale,
            renderScale,
            zoomFactor: scale,
            mode: mode === "width" ? "width" : "all",
            percentage: `${Math.round(renderScale * 100)}%`
        };
    }

    function getPreferredViewMode(bounds, width, height, diagramType = "") {
        const contentWidth = Math.max(1, Number(bounds.width) || 1);
        const contentHeight = Math.max(1, Number(bounds.height) || 1);
        const viewportHeight = Math.max(1, Number(height) || 1);
        const isLongVerticalActivity = diagramType === "activity" && contentHeight / contentWidth >= 1.25 && contentHeight / viewportHeight >= 1.2;
        return isLongVerticalActivity ? "width" : "all";
    }

    function getFitViewBox(bounds, width, height, padding = 0) {
        const viewportWidth = Math.max(1, Number(width) || 1);
        const viewportHeight = Math.max(1, Number(height) || 1);
        const contentWidth = Math.max(1, Number(bounds.width) || 1) + padding * 2;
        const contentHeight = Math.max(1, Number(bounds.height) || 1) + padding * 2;
        const aspect = viewportWidth / viewportHeight;
        let fittedWidth = contentWidth;
        let fittedHeight = contentHeight;
        if (fittedWidth / fittedHeight < aspect) fittedWidth = fittedHeight * aspect;
        else fittedHeight = fittedWidth / aspect;
        const centerX = Number(bounds.x || 0) + Number(bounds.width || 1) / 2;
        const centerY = Number(bounds.y || 0) + Number(bounds.height || 1) / 2;
        return { x: centerX - fittedWidth / 2, y: centerY - fittedHeight / 2, width: fittedWidth, height: fittedHeight, centerX, centerY };
    }

    function zoomViewBox(viewBox, factor, anchorX = 0.5, anchorY = 0.5) {
        const multiplier = Math.max(0.0001, Number(factor) || 1);
        const xRatio = Math.max(0, Math.min(1, Number(anchorX)));
        const yRatio = Math.max(0, Math.min(1, Number(anchorY)));
        const anchor = { x: viewBox.x + viewBox.width * xRatio, y: viewBox.y + viewBox.height * yRatio };
        const width = viewBox.width / multiplier;
        const height = viewBox.height / multiplier;
        return { x: anchor.x - width * xRatio, y: anchor.y - height * yRatio, width, height };
    }

    function getViewBoxForViewport(bounds, zoomFactor, width, height, center = null, padding = 0) {
        const fit = getFitViewBox(bounds, width, height, padding);
        const factor = clamp(zoomFactor);
        const viewWidth = fit.width / factor;
        const viewHeight = fit.height / factor;
        const centerX = Number.isFinite(center?.x) ? center.x : fit.centerX;
        const centerY = Number.isFinite(center?.y) ? center.y : fit.centerY;
        return { x: centerX - viewWidth / 2, y: centerY - viewHeight / 2, width: viewWidth, height: viewHeight, centerX, centerY };
    }

    function panViewBox(viewBox, deltaX, deltaY, viewportWidth, viewportHeight) {
        return {
            x: viewBox.x - Number(deltaX || 0) * viewBox.width / Math.max(1, Number(viewportWidth) || 1),
            y: viewBox.y - Number(deltaY || 0) * viewBox.height / Math.max(1, Number(viewportHeight) || 1),
            width: viewBox.width,
            height: viewBox.height
        };
    }

    return { bindControls, getViewportGeometry, getPreferredViewMode, getFitViewBox, getViewBoxForViewport, zoomViewBox, panViewBox };
});
