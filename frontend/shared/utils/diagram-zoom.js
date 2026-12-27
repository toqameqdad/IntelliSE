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

    return { bindControls, getViewportGeometry, getPreferredViewMode };
});
