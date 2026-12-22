(function (root, factory) {
    const layout = factory();
    if (typeof module === "object" && module.exports) module.exports = layout;
    if (root) root.IntelliSEDiagramLayout = layout;
})(typeof window === "undefined" ? globalThis : window, function () {
    "use strict";

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function wrapLabel(value, maxChars) {
        const words = String(value || "").trim().split(/\s+/).filter(Boolean);
        if (!words.length) return [""];
        const lines = [];
        let line = "";
        for (const word of words) {
            if (line && `${line} ${word}`.length > maxChars) {
                lines.push(line);
                line = word;
            } else {
                line = line ? `${line} ${word}` : word;
            }
        }
        if (line) lines.push(line);
        return lines;
    }

    function nodeDimensions(node) {
        const system = node.type === "system";
        const lines = wrapLabel(node.label, system ? 25 : 22);
        const longest = Math.max(0, ...lines.map(line => line.length));
        const width = clamp(Math.max(system ? 230 : 150, longest * 8 + 34), system ? 230 : 150, system ? 320 : 250);
        const height = Math.max(system ? 88 : 64, lines.length * 19 + 30);
        return { width, height, lines };
    }

    function layoutContext(data) {
        const nodes = (data.nodes || []).map(node => ({ ...node }));
        const system = nodes.find(node => node.type === "system") || nodes[0];
        if (!system) return { ...data, nodes };

        const entities = nodes.filter(node => node.id !== system.id);
        const dimensions = new Map(nodes.map(node => [node.id, nodeDimensions(node)]));
        const maxEntityWidth = Math.max(150, ...entities.map(node => dimensions.get(node.id).width));
        const maxEntityHeight = Math.max(64, ...entities.map(node => dimensions.get(node.id).height));
        const systemSize = dimensions.get(system.id);
        const count = entities.length;
        const centerX = Math.max(600, maxEntityWidth + systemSize.width + 300);
        const centerY = Math.max(480, maxEntityHeight + systemSize.height + 260);
        const radiusX = Math.max(430, systemSize.width / 2 + maxEntityWidth / 2 + 260, count * 88);
        const radiusY = Math.max(330, systemSize.height / 2 + maxEntityHeight / 2 + 220, count * 72);
        const startAngle = count === 1 ? Math.PI : count === 2 ? 0 : -Math.PI / 2;

        system.x = centerX;
        system.y = centerY;
        entities.forEach((node, index) => {
            const angle = startAngle + (Math.PI * 2 * index / Math.max(1, count));
            node.x = Math.round(centerX + Math.cos(angle) * radiusX);
            node.y = Math.round(centerY + Math.sin(angle) * radiusY);
        });

        return { ...data, nodes };
    }

    function getBounds(data, padding = 70) {
        const nodes = data.nodes || [];
        if (!nodes.length) return { x: 0, y: 0, width: 800, height: 480 };
        const boxes = nodes.map(node => {
            const { width, height } = nodeDimensions(node);
            return { left: node.x - width / 2, right: node.x + width / 2, top: node.y - height / 2, bottom: node.y + height / 2 };
        });
        const positioned = positionContextLabels(data);
        for (const edge of positioned.edges || []) {
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            if (!source || !target) continue;
            const route = contextRoute(edge, source, target, positioned.edges, data);
            const lines = wrapLabel(edge.label, 28);
            const width = Math.min(260, Math.max(138, Math.max(...lines.map(line => line.length), 1) * 7.5 + 22));
            const height = Math.max(28, lines.length * 17 + 12);
            boxes.push({
                left: route.labelPoint.x - width / 2,
                right: route.labelPoint.x + width / 2,
                top: route.labelPoint.y - 13,
                bottom: route.labelPoint.y - 13 + height
            });
        }
        const left = Math.min(...boxes.map(box => box.left)) - padding;
        const right = Math.max(...boxes.map(box => box.right)) + padding;
        const top = Math.min(...boxes.map(box => box.top)) - padding;
        const bottom = Math.max(...boxes.map(box => box.bottom)) + padding;
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    function positionContextLabels(data) {
        const nodes = data.nodes || [];
        const edges = (data.edges || []).map(edge => ({ ...edge }));
        const nodeBoxes = nodes.map(node => {
            const size = nodeDimensions(node);
            return { left: node.x - size.width / 2, right: node.x + size.width / 2, top: node.y - size.height / 2, bottom: node.y + size.height / 2 };
        });
        const occupied = [];
        for (const edge of edges) {
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            if (!source || !target || !String(edge.label || "").trim()) continue;
            const base = contextRoute({ ...edge, layoutLabel: null }, source, target, edges, data).labelPoint;
            const lines = wrapLabel(edge.label, 28);
            const width = Math.min(260, Math.max(138, Math.max(...lines.map(line => line.length), 1) * 7.5 + 22));
            const height = Math.max(28, lines.length * 17 + 12);
            const stepX = Math.max(84, Math.min(128, width * 0.45));
            const stepY = Math.max(92, height + 24);
            let chosen = null;
            const maxRing = Math.max(4, edges.length * 2);
            for (let ring = 0; ring <= maxRing && !chosen; ring++) {
                const offsets = ring === 0 ? [[0, 0]] : [];
                if (ring > 0) {
                    for (let x = -ring; x <= ring; x++) {
                        offsets.push([x * stepX, -ring * stepY], [x * stepX, ring * stepY]);
                    }
                    for (let y = -ring + 1; y < ring; y++) offsets.push([-ring * stepX, y * stepY], [ring * stepX, y * stepY]);
                }
                for (const [offsetX, offsetY] of offsets) {
                    const candidate = { x: base.x + offsetX, y: base.y + offsetY };
                    const box = { left: candidate.x - width / 2, right: candidate.x + width / 2, top: candidate.y - 13, bottom: candidate.y - 13 + height };
                    const intersects = other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top;
                    if (!nodeBoxes.some(intersects) && !occupied.some(intersects)) {
                        chosen = candidate;
                        occupied.push(box);
                        break;
                    }
                }
            }
            edge.layoutLabel = chosen || base;
        }
        return { ...data, edges };
    }

    function contextRoute(edge, source, target, edges, data) {
        const sourceSize = nodeDimensions(source);
        const targetSize = nodeDimensions(target);
        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const pair = edges.filter(candidate =>
            (candidate.source === edge.source && candidate.target === edge.target) ||
            (candidate.source === edge.target && candidate.target === edge.source)
        );
        const laneIndex = pair.findIndex(candidate => candidate === edge || (edge.id && candidate.id === edge.id));
        const lane = (laneIndex - (pair.length - 1) / 2) * 72;
        const sourceSign = horizontal ? Math.sign(dx) || 1 : Math.sign(dy) || 1;
        const sourcePortOffset = horizontal ? clamp(lane, -sourceSize.height / 2 + 12, sourceSize.height / 2 - 12) : clamp(lane, -sourceSize.width / 2 + 12, sourceSize.width / 2 - 12);
        const targetPortOffset = horizontal ? clamp(lane, -targetSize.height / 2 + 12, targetSize.height / 2 - 12) : clamp(lane, -targetSize.width / 2 + 12, targetSize.width / 2 - 12);
        const start = horizontal
            ? { x: source.x + sourceSign * sourceSize.width / 2, y: source.y + sourcePortOffset }
            : { x: source.x + sourcePortOffset, y: source.y + sourceSign * sourceSize.height / 2 };
        const endSign = horizontal ? -sourceSign : -sourceSign;
        const end = horizontal
            ? { x: target.x + endSign * targetSize.width / 2, y: target.y + targetPortOffset }
            : { x: target.x + targetPortOffset, y: target.y + endSign * targetSize.height / 2 };
        const bend = horizontal
            ? (start.x + end.x) / 2
            : (start.y + end.y) / 2;
        const points = horizontal
            ? [start, { x: bend, y: start.y }, { x: bend, y: end.y }, end]
            : [start, { x: start.x, y: bend }, { x: end.x, y: bend }, end];
        const cleanPoints = points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
        const directionSide = lane < 0 ? -1 : 1;
        const labelPoint = horizontal
            ? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 + directionSide * 112 }
            : { x: (start.x + end.x) / 2 + directionSide * 112, y: (start.y + end.y) / 2 };
        return { points: cleanPoints, labelPoint: edge.layoutLabel || labelPoint, lane, horizontal };
    }

    return { wrapLabel, nodeDimensions, layoutContext, positionContextLabels, getBounds, contextRoute };
});
