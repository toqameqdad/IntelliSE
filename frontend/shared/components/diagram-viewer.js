(function (root) {
    "use strict";

    const layout = () => root.IntelliSEDiagramLayout;
    const zoom = () => root.IntelliSEDiagramZoom;
    let nextId = 0;

    function prepare(data, type) {
        const engine = layout();
        if (!engine || !Array.isArray(data?.nodes) || !Array.isArray(data?.edges)) return null;
        let result = type === "context" ? engine.layoutContext(data)
            : type === "useCase" ? engine.layoutUseCase(data)
                : type === "activity" ? engine.layoutActivity(data)
                    : engine.layoutObject(data);
        if (type === "context") result = engine.positionContextLabels(result);
        if (type === "activity") {
            const routes = new Map(result.edges.flatMap((edge, index) => {
                const source = result.nodes.find(node => node.id === edge.source);
                const target = result.nodes.find(node => node.id === edge.target);
                return source && target ? [[edge.id ?? index, routeFor(edge, source, target, type, result)]] : [];
            }));
            const boxes = result.nodes.map(node => { const size = dimensions(node, type); return { left: node.x - size.width / 2 - 8, right: node.x + size.width / 2 + 8, top: node.y - size.height / 2 - 8, bottom: node.y + size.height / 2 + 8 }; });
            result = engine.positionActivityBranchLabels(result, routes, boxes);
        }
        return result;
    }

    function dimensions(node, type) {
        const engine = layout();
        if (type === "context") return engine.nodeDimensions(node);
        if (type === "useCase") return engine.useCaseDimensions(node);
        if (type === "activity") return engine.activityNodeDimensions(node);
        return engine.objectDimensions(node);
    }

    function routeFor(edge, source, target, type, data) {
        const engine = layout();
        if (type === "context") return engine.contextRoute(edge, source, target, data.edges, data);
        if (type === "useCase") return engine.useCaseAssociationRoute(source, target) || {
            points: [{ x: source.x, y: source.y }, { x: target.x, y: target.y }],
            labelPoint: { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }
        };
        const a = dimensions(source, type);
        const b = dimensions(target, type);
        const boundaryPoint = (node, other, size) => {
            const dx = other.x - node.x;
            const dy = other.y - node.y;
            if (!dx && !dy) return { x: node.x, y: node.y };
            const scale = type === "activity" && ["start", "end"].includes(node.type)
                ? 1 / Math.sqrt((dx / (size.width / 2)) ** 2 + (dy / (size.height / 2)) ** 2)
                : 1 / Math.max(Math.abs(dx) / (size.width / 2), Math.abs(dy) / (size.height / 2));
            return { x: node.x + dx * scale, y: node.y + dy * scale };
        };
        const horizontal = Math.abs(target.x - source.x) >= Math.abs(target.y - source.y);
        const start = boundaryPoint(source, target, a);
        const end = boundaryPoint(target, source, b);
        const peers = data.edges.filter(candidate => candidate.source === edge.source && candidate.target === edge.target || candidate.source === edge.target && candidate.target === edge.source);
        const laneIndex = Math.max(0, peers.findIndex(candidate => candidate.id === edge.id));
        const lane = (laneIndex - (peers.length - 1) / 2) * 34;
        const middle = horizontal ? (start.x + end.x) / 2 + lane : (start.y + end.y) / 2 + lane;
        const points = horizontal ? [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end] : [start, { x: start.x, y: middle }, { x: end.x, y: middle }, end];
        return { points: points.filter((point, index) => !index || point.x !== points[index - 1].x || point.y !== points[index - 1].y), labelPoint: horizontal ? { x: middle, y: (start.y + end.y) / 2 - 22 } : { x: (start.x + end.x) / 2 + 18, y: middle - 22 } };
    }

    function getBounds(data, type) {
        const engine = layout();
        if (type === "context") return engine.getBounds(data);
        if (type === "useCase") return engine.getUseCaseBounds(data);
        const boxes = [];
        for (const node of data.nodes) {
            const size = dimensions(node, type);
            const actorTop = type === "useCase" && node.type === "actor" ? node.y - 92 : node.y - size.height / 2;
            boxes.push({ left: node.x - size.width / 2, right: node.x + size.width / 2, top: actorTop, bottom: node.y + size.height / 2 });
        }
        for (const edge of data.edges) {
            const source = data.nodes.find(node => node.id === edge.source);
            const target = data.nodes.find(node => node.id === edge.target);
            if (!source || !target) continue;
            const route = routeFor(edge, source, target, type, data);
            for (const point of route.points) boxes.push({ left: point.x - 12, right: point.x + 12, top: point.y - 12, bottom: point.y + 12 });
            if (edge.label) {
                const point = edge.layoutLabel || route.labelPoint;
                const lines = engine.wrapLabel(edge.label, type === "activity" ? 12 : 24);
                const width = Math.max(60, Math.max(...lines.map(line => line.length)) * 9 + 26);
                const height = Math.max(32, lines.length * 22 + 8);
                boxes.push({ left: point.x - width / 2, right: point.x + width / 2, top: point.y - height / 2, bottom: point.y + height / 2 });
            }
        }
        if (!boxes.length) return { x: 0, y: 0, width: 800, height: 480 };
        const padding = 60;
        const left = Math.min(...boxes.map(box => box.left)) - padding;
        const right = Math.max(...boxes.map(box => box.right)) + padding;
        const top = Math.min(...boxes.map(box => box.top)) - padding;
        const bottom = Math.max(...boxes.map(box => box.bottom)) + padding;
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    function svgNode(tag, attributes = {}) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
        Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
        return node;
    }

    function drawNode(svg, node, type, engine) {
        const size = dimensions(node, type);
        const group = svgNode("g", { "data-node-id": node.id });
        const rect = (x, y, width, height, fill = "#fff", rx = 12) => svgNode("rect", { x, y, width, height, rx, fill, stroke: "#76509b", "stroke-width": 2 });
        const text = (value, x, y, options = {}) => {
            const element = svgNode("text", { x, y, "text-anchor": options.anchor || "middle", "font-size": options.size || 16, "font-weight": options.weight || 600, fill: options.fill || "#30243e", "font-family": "Inter, Segoe UI, sans-serif", "text-decoration": options.decoration || "none" });
            const lines = engine.wrapLabel(value, options.chars || 24);
            lines.forEach((line, index) => {
                const span = svgNode("tspan", { x, dy: index === 0 ? 0 : options.lineHeight || 23 });
                span.textContent = line;
                element.appendChild(span);
            });
            group.appendChild(element);
        };

        if (type === "useCase" && node.type === "actor") {
            group.append(svgNode("circle", { cx: node.x, cy: node.y - 47, r: 13, fill: "#fff", stroke: "#76509b", "stroke-width": 2 }), svgNode("path", { d: `M ${node.x} ${node.y - 33} L ${node.x} ${node.y + 17} M ${node.x - 24} ${node.y - 16} L ${node.x + 24} ${node.y - 16} M ${node.x} ${node.y + 17} L ${node.x - 22} ${node.y + 48} M ${node.x} ${node.y + 17} L ${node.x + 22} ${node.y + 48}`, fill: "none", stroke: "#76509b", "stroke-width": 2.5 }));
            text(node.label || "Actor", node.x, node.y + 73, { size: 14 });
            svg.appendChild(group);
            return;
        }
        if (type === "activity" && (node.type === "start" || node.type === "end")) {
            group.appendChild(svgNode("circle", { cx: node.x, cy: node.y, r: size.width / 2, fill: node.type === "start" ? "#76509b" : "#fff", stroke: "#76509b", "stroke-width": 3 }));
            if (node.type === "end") group.appendChild(svgNode("circle", { cx: node.x, cy: node.y, r: size.width / 2 - 6, fill: "#76509b" }));
            svg.appendChild(group);
            return;
        }
        if (type === "activity" && (node.type === "fork" || node.type === "join")) {
            group.appendChild(rect(node.x - size.width / 2, node.y - size.height / 2, size.width, size.height, "#76509b", 3));
            svg.appendChild(group);
            return;
        }
        if (type === "activity" && node.type === "decision") {
            group.appendChild(svgNode("polygon", { points: `${node.x},${node.y-size.height/2} ${node.x+size.width/2},${node.y} ${node.x},${node.y+size.height/2} ${node.x-size.width/2},${node.y}`, fill: "#f5eff9", stroke: "#76509b", "stroke-width": 2 }));
            text(node.label, node.x, node.y - (size.lines.length - 1) * 12, { chars: 19, lineHeight: 24, size: 13 });
            svg.appendChild(group);
            return;
        }
        if (type === "useCase" && node.type === "useCase") {
            group.appendChild(svgNode("ellipse", { cx: node.x, cy: node.y, rx: size.width / 2, ry: size.height / 2, fill: "#f5eff9", stroke: "#76509b", "stroke-width": 2 }));
            text(node.label, node.x, node.y - (size.lines.length - 1) * 12, { chars: 25, lineHeight: 24, size: 14 });
            svg.appendChild(group);
            return;
        }
        if (type === "object") {
            const left = node.x - size.width / 2;
            const top = node.y - size.height / 2;
            group.appendChild(rect(left, top, size.width, size.height, "#fff", 4));
            let y = top + 27;
            for (const line of size.nameLines) { text(line, node.x, y, { chars: 28, size: 14, decoration: "underline" }); y += 22; }
            for (const line of size.classLines) { text(line, node.x, y, { chars: 28, size: 14 }); y += 22; }
            if (size.hasAttributes) {
                group.appendChild(svgNode("line", { x1: left, y1: top + size.headerHeight, x2: left + size.width, y2: top + size.headerHeight, stroke: "#c9b9d8" }));
                size.attributeLines.forEach((line, index) => text(line, left + 14, top + size.headerHeight + 23 + index * 22, { anchor: "start", chars: 32, size: 13, weight: 450 }));
            }
            svg.appendChild(group);
            return;
        }
        const x = node.x - size.width / 2;
        const y = node.y - size.height / 2;
        group.appendChild(rect(x, y, size.width, size.height, node.type === "system" ? "#76509b" : "#f5eff9", node.type === "action" ? 15 : 8));
        text(node.label || node.id, node.x, node.y - (size.lines.length - 1) * 11, { chars: type === "context" ? 25 : 24, size: 14, fill: node.type === "system" ? "#fff" : "#30243e" });
        svg.appendChild(group);
    }

    function renderSvg(svg, data, type, boundaryLabel) {
        const engine = layout();
        const marker = `workspaceDiagramArrow${++nextId}`;
        const defs = svgNode("defs");
        const arrow = svgNode("marker", { id: marker, markerWidth: 10, markerHeight: 10, refX: 9, refY: 5, orient: "auto", markerUnits: "strokeWidth" });
        arrow.appendChild(svgNode("path", { d: "M0 0 L10 5 L0 10 Z", fill: "#76509b" }));
        defs.appendChild(arrow); svg.appendChild(defs);
        if (type === "useCase" && data.systemBoundary) {
            const boundary = data.systemBoundary;
            svg.appendChild(svgNode("rect", { x: boundary.x, y: boundary.y, width: boundary.width, height: boundary.height, rx: 12, fill: "#fbf9fd", stroke: "#9b7bb5", "stroke-width": 2 }));
            const title = svgNode("text", { x: boundary.x + 20, y: boundary.y + 32, "font-size": 17, "font-weight": 700, fill: "#4f3567", "font-family": "Inter, Segoe UI, sans-serif" });
            title.textContent = data.systemName || data.system || boundaryLabel;
            svg.appendChild(title);
        }
        data.edges.forEach(edge => {
            const source = data.nodes.find(node => node.id === edge.source);
            const target = data.nodes.find(node => node.id === edge.target);
            if (!source || !target) return;
            const route = routeFor(edge, source, target, type, data);
            const path = svgNode("polyline", { points: route.points.map(point => `${point.x},${point.y}`).join(" "), fill: "none", stroke: "#76509b", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" });
            if (["context", "activity"].includes(type)) path.setAttribute("marker-end", `url(#${marker})`);
            if (type === "useCase" && /include|extend/i.test(String(edge.label || ""))) {
                path.setAttribute("stroke-dasharray", "6 4");
                path.setAttribute("marker-end", `url(#${marker})`);
            }
            svg.appendChild(path);
            if (edge.label) {
                const point = edge.layoutLabel || route.labelPoint;
                const label = svgNode("text", { x: point.x, y: point.y, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: "#51396b", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "font-family": "Inter, Segoe UI, sans-serif" });
                engine.wrapLabel(type === "useCase" && /include/i.test(edge.label) ? "<<include>>" : type === "useCase" && /extend/i.test(edge.label) ? "<<extend>>" : edge.label, type === "activity" ? 12 : 24).forEach((line, index) => {
                    const span = svgNode("tspan", { x: point.x, dy: index === 0 ? 0 : 20 }); span.textContent = line; label.appendChild(span);
                });
                svg.appendChild(label);
            }
        });
        data.nodes.forEach(node => drawNode(svg, node, type, engine));
    }

    function create({ container, data, type, controls = true, boundaryLabel = "System Boundary" }) {
        const prepared = prepare(data, type);
        if (!prepared) { container.textContent = "This approved diagram is unavailable."; return null; }
        const stage = document.createElement("div"); stage.className = "workspace-diagram-stage";
        const toolbar = document.createElement("div"); toolbar.className = "workspace-diagram-toolbar"; toolbar.setAttribute("role", "group"); toolbar.setAttribute("aria-label", `${type} diagram controls`);
        const viewport = document.createElement("div"); viewport.className = "workspace-diagram-canvas";
        const svg = svgNode("svg", { role: "img", "aria-label": `${type} approved diagram`, width: "100%", height: "100%", preserveAspectRatio: "xMidYMid meet" });
        svg.style.width = "100%"; svg.style.height = "100%";
        const bound = getBounds(prepared, type);
        const zoomApi = zoom();
        const state = { zoom: 1, center: null, viewBox: null, width: 0, height: 0, destroyed: false, observer: null };
        let pendingWheelAnchor = null;
        const setViewBox = box => {
            state.viewBox = { x: box.x, y: box.y, width: box.width, height: box.height };
            state.center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
        };
        const dimensions = () => ({ width: Math.max(1, viewport.clientWidth || 900), height: Math.max(1, viewport.clientHeight || 570) });
        const updateForViewport = () => {
            if (state.destroyed) return;
            const size = dimensions();
            if (state.width === size.width && state.height === size.height && state.viewBox) return;
            state.width = size.width; state.height = size.height;
            setViewBox(zoomApi.getViewBoxForViewport(bound, state.zoom, size.width, size.height, state.center, 12));
        };
        const applyZoom = (factor, anchor = null) => {
            const size = dimensions();
            if (!state.viewBox) updateForViewport();
            const nextZoom = zoomApi.clamp ? zoomApi.clamp(factor) : Math.max(0.4, Math.min(2.5, Number(factor) || 1));
            const ratio = nextZoom / state.zoom;
            if (anchor) setViewBox(zoomApi.zoomViewBox(state.viewBox, ratio, anchor.x, anchor.y));
            else setViewBox(zoomApi.zoomViewBox(state.viewBox, ratio, 0.5, 0.5));
            state.zoom = nextZoom;
            return size;
        };
        const fitToView = () => {
            state.zoom = 1;
            const size = dimensions(); state.width = size.width; state.height = size.height;
            setViewBox(zoomApi.getViewBoxForViewport(bound, 1, size.width, size.height, null, 12));
        };
        svg.setAttribute("data-fit-view-box", `${bound.x} ${bound.y} ${bound.width} ${bound.height}`);
        if (controls) {
            const makeButton = (name, label, icon) => { const button = document.createElement("button"); button.type = "button"; button.className = "workspace-diagram-control"; button.setAttribute("aria-label", label); button.title = label; button.textContent = icon; toolbar.appendChild(button); return button; };
            const out = makeButton("out", "Zoom out", "−");
            const level = document.createElement("span"); level.className = "workspace-diagram-zoom-level"; level.setAttribute("aria-live", "polite"); level.textContent = "100%"; toolbar.appendChild(level);
            const input = makeButton("in", "Zoom in", "+");
            const fit = makeButton("fit", "Fit to view", "Fit");
            const reset = makeButton("reset", "Reset view", "Reset");
            const full = makeButton("fullscreen", "Open fullscreen diagram", "Fullscreen");
            const zoomControl = zoomApi.bindControls({ zoomInButton: input, zoomOutButton: out, initialMode: "all", onChange: (factor, _old, mode) => {
                applyZoom(factor, pendingWheelAnchor);
                pendingWheelAnchor = null;
                level.textContent = `${Math.round(factor * 100)}%`;
            } });
            const resetView = () => { zoomControl.setZoom(1, "all"); fitToView(); level.textContent = "100%"; };
            fit.addEventListener("click", resetView);
            reset.addEventListener("click", resetView);
            full.addEventListener("click", () => stage.dispatchEvent(new CustomEvent("diagramfullscreen", { bubbles: true, detail: { svg, bounds: bound, zoom: state.zoom, center: state.center } })));
            viewport.addEventListener("wheel", event => {
                if (!event.ctrlKey && !event.metaKey) return;
                event.preventDefault();
                const rect = viewport.getBoundingClientRect();
                const anchor = { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height))) };
                const factor = Math.max(0.4, Math.min(2.5, zoomControl.getZoom() * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
                pendingWheelAnchor = anchor;
                zoomControl.setZoom(factor);
                pendingWheelAnchor = null;
            }, { passive: false });
            viewport.addEventListener("pointerdown", event => {
                if (event.button !== 0 || event.target.closest("g")) return;
                const startX = event.clientX; const startY = event.clientY; const original = { ...state.viewBox };
                viewport.setPointerCapture(event.pointerId); viewport.classList.add("is-panning");
                const move = current => setViewBox(zoomApi.panViewBox(original, current.clientX - startX, current.clientY - startY, viewport.clientWidth, viewport.clientHeight));
                const stop = () => { viewport.classList.remove("is-panning"); viewport.removeEventListener("pointermove", move); viewport.removeEventListener("pointerup", stop); viewport.removeEventListener("pointercancel", stop); };
                viewport.addEventListener("pointermove", move); viewport.addEventListener("pointerup", stop); viewport.addEventListener("pointercancel", stop);
            });
            updateForViewport();
            if ("ResizeObserver" in window) { state.observer = new ResizeObserver(updateForViewport); state.observer.observe(viewport); }
        } else updateForViewport();
        renderSvg(svg, prepared, type, boundaryLabel);
        viewport.appendChild(svg); stage.append(toolbar, viewport); container.replaceChildren(stage);
        return { stage, viewport, svg, prepared, bounds: bound, fit: fitToView, getViewState: () => ({ zoom: state.zoom, center: state.center && { ...state.center }, viewBox: state.viewBox && { ...state.viewBox } }), destroy() { state.destroyed = true; state.observer?.disconnect(); } };
    }

    root.IntelliSEDiagramViewer = Object.freeze({ create, prepare, getBounds });
})(window);
