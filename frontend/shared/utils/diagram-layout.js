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
        const lines = wrapLabel(node.label, system ? 25 : 21);
        const longest = Math.max(0, ...lines.map(line => line.length));
        const width = clamp(Math.max(system ? 280 : 190, longest * 10 + 52), system ? 280 : 190, system ? 400 : 340);
        const height = Math.max(system ? 110 : 88, lines.length * 24 + 42);
        return { width, height, lines };
    }

    function activityNodeDimensions(node) {
        const label = String(node.label || "").trim();
        if (node.type === "start" || node.type === "end") return { width: 42, height: 42, lines: [] };
        if (node.type === "fork" || node.type === "join") return { width: 320, height: 26, lines: [] };
        const decision = node.type === "decision";
        const lines = wrapLabel(label, decision ? 19 : 24);
        const longest = Math.max(0, ...lines.map(line => line.length));
        const width = clamp(Math.max(decision ? 220 : 300, longest * (decision ? 12 : 11) + (decision ? 88 : 72)), decision ? 220 : 300, decision ? 380 : 460);
        const height = Math.max(decision ? 150 : 104, lines.length * (decision ? 28 : 27) + (decision ? 72 : 52));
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
            if (!String(edge.label || "").trim()) continue;
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            if (!source || !target) continue;
            const route = contextRoute(edge, source, target, positioned.edges, data);
            for (const point of route.points) {
                boxes.push({ left: point.x - 12, right: point.x + 12, top: point.y - 12, bottom: point.y + 12 });
            }
            const lines = wrapLabel(edge.label, 25);
            const width = Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
            const height = Math.max(40, lines.length * 25 + 18);
            const labelPoint = edge.layoutLabel || route.labelPoint;
            boxes.push({
                left: labelPoint.x - width / 2,
                right: labelPoint.x + width / 2,
                top: labelPoint.y - 20,
                bottom: labelPoint.y - 20 + height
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
        const routes = edges.map(edge => {
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            return source && target ? contextRoute({ ...edge, layoutLabel: null }, source, target, edges, data).points : [];
        });
        for (const edge of edges) {
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            if (!source || !target || !String(edge.label || "").trim()) continue;
            const base = contextRoute({ ...edge, layoutLabel: null }, source, target, edges, data).labelPoint;
            const lines = wrapLabel(edge.label, 25);
            const width = Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
            const height = Math.max(40, lines.length * 25 + 18);
            const stepX = Math.max(96, Math.min(150, width * 0.48));
            const stepY = Math.max(112, height + 38);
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
                    const box = { left: candidate.x - width / 2, right: candidate.x + width / 2, top: candidate.y - 20, bottom: candidate.y - 20 + height };
                    const intersects = other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top;
                    const hitsArrow = routes.some(points => routeIntersectsBox(points, box, 12));
                    if (!nodeBoxes.some(intersects) && !occupied.some(intersects) && !hitsArrow) {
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

    function positionActivityBranchLabels(data, routes, nodeBoxes) {
        const edges = (data.edges || []).map(edge => ({ ...edge }));
        const decisionIds = new Set((data.nodes || []).filter(node => node.type === "decision").map(node => node.id));
        const occupied = [];
        const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const getBox = (point, width, height) => ({ left: point.x - width / 2, right: point.x + width / 2, top: point.y - height / 2, bottom: point.y + height / 2 });

        edges.forEach(edge => {
            if (!decisionIds.has(edge.source) || !String(edge.label || "").trim()) return;
            const route = routes.get(edge.id);
            const points = route?.points || [];
            if (points.length < 2) return;

            const lines = wrapLabel(String(edge.label).trim(), 12);
            const width = Math.max(76, Math.min(180, Math.max(...lines.map(line => line.length), 1) * 11 + 28));
            const height = Math.max(36, lines.length * 23 + 12);
            const start = points[0];
            const firstSegment = points.slice(1).find(point => Math.hypot(point.x - start.x, point.y - start.y) > 1);
            if (!firstSegment) return;
            const dx = firstSegment.x - start.x;
            const dy = firstSegment.y - start.y;
            const horizontal = Math.abs(dx) > Math.abs(dy);
            const direction = horizontal ? Math.sign(dx) || 1 : Math.sign(dy) || 1;
            const fractions = [0.5, 0.35, 0.65, 0.2, 0.8];
            const sides = [1, -1];
            const distances = [horizontal ? height / 2 + 16 : width / 2 + 16];
            const distanceStep = Math.max(18, Math.min(width, height) * 0.32);
            for (let step = 1; step <= 40; step++) distances.push((horizontal ? height / 2 : width / 2) + 16 + step * distanceStep);
            let chosen = null;

            for (const distance of distances) {
                for (const side of sides) {
                    for (const fraction of fractions) {
                        const anchor = { x: start.x + dx * fraction, y: start.y + dy * fraction };
                        const center = horizontal
                            ? { x: anchor.x, y: anchor.y + side * distance }
                            : { x: anchor.x + side * distance, y: anchor.y };
                        const box = getBox(center, width, height);
                        if (nodeBoxes.some(nodeBox => intersects(box, nodeBox)) || occupied.some(other => intersects(box, other))) continue;
                        if ([...routes.values()].some(candidate => routeIntersectsBox(candidate.points || [], box, 13))) continue;
                        chosen = { center, box };
                        break;
                    }
                    if (chosen) break;
                }
                if (chosen) break;
            }

            if (!chosen) return;
            edge.layoutLabel = { x: chosen.center.x, y: chosen.center.y };
            edge.layoutLabelBounds = chosen.box;
            edge.layoutBranchDirection = horizontal ? (direction > 0 ? "right" : "left") : (direction > 0 ? "down" : "up");
            occupied.push(chosen.box);
        });
        return { ...data, edges };
    }

    function routeIntersectsBox(points, box, margin = 0) {
        const expanded = { left: box.left - margin, right: box.right + margin, top: box.top - margin, bottom: box.bottom + margin };
        for (let index = 1; index < points.length; index++) {
            const first = points[index - 1];
            const second = points[index];
            if (first.x === second.x) {
                if (first.x >= expanded.left && first.x <= expanded.right && Math.max(Math.min(first.y, second.y), expanded.top) <= Math.min(Math.max(first.y, second.y), expanded.bottom)) return true;
            } else if (first.y === second.y) {
                if (first.y >= expanded.top && first.y <= expanded.bottom && Math.max(Math.min(first.x, second.x), expanded.left) <= Math.min(Math.max(first.x, second.x), expanded.right)) return true;
            }
        }
        return false;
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

    function useCaseDimensions(node) {
        if (node.type === "actor") return { width: 170, height: 184 };
        if (node.type === "useCase") {
            const lines = wrapLabel(node.label, 25);
            const longest = Math.max(0, ...lines.map(line => line.length));
            return { width: clamp(Math.max(340, longest * 10 + 72), 340, 430), height: Math.max(132, lines.length * 28 + 48), lines };
        }
        return nodeDimensions(node);
    }

    function objectDimensions(node) {
        const attributes = Array.isArray(node.attributes) ? node.attributes.map(value => typeof value === "string" ? value : `${value?.name || "attribute"} = ${value?.value ?? ""}`).map(value => value.trim()).filter(Boolean) : [];
        const header = String(node.label || "object : Class").trim();
        const colon = header.indexOf(":");
        const name = colon >= 0 ? header.slice(0, colon).trim() : header;
        const className = colon >= 0 ? header.slice(colon + 1).trim() : "";
        const nameLines = wrapLabel(name, 28);
        const classLines = wrapLabel(className, 28).filter(Boolean);
        const attributeLines = attributes.flatMap(value => wrapLabel(value, 32));
        const longest = Math.max(name.length, className.length, ...attributeLines.map(value => value.length));
        const headerHeight = Math.max(58, (nameLines.length + classLines.length) * 23 + 16);
        const hasAttributes = attributeLines.length > 0;
        const attributeHeight = hasAttributes ? 18 + attributeLines.length * 25 : 0;
        return { width: clamp(Math.max(210, longest * 9.2 + 42), 210, 440), height: headerHeight + attributeHeight, headerHeight, hasAttributes, nameLines, classLines, attributes, attributeLines };
    }

    function useCaseAssociationRoute(source, target) {
        if (!source || !target || ![source.type, target.type].includes("actor") || ![source.type, target.type].includes("useCase")) return null;
        const endpoint = (node, other) => {
            const dx = other.x - node.x;
            if (node.type === "actor") {
                const centerY = node.y - 5;
                const dy = other.y - centerY;
                const scale = Math.min(25 / (Math.abs(dx) || Infinity), 43 / (Math.abs(dy) || Infinity));
                return { x: node.x + dx * scale, y: centerY + dy * scale };
            }
            const dy = other.y - node.y;
            const dimensions = useCaseDimensions(node);
            const scale = 1 / Math.sqrt((dx / (dimensions.width / 2)) ** 2 + (dy / (dimensions.height / 2)) ** 2 || 1);
            return { x: node.x + dx * scale, y: node.y + dy * scale };
        };
        const start = endpoint(source, target);
        const end = endpoint(target, source);
        return { points: [start, end], labelPoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } };
    }

    function layoutUseCase(data) {
        const nodes = (data.nodes || []).map(node => ({ ...node }));
        const edges = (data.edges || []).map(edge => ({ ...edge }));
        const cases = nodes.filter(node => node.type === "useCase");
        const actors = nodes.filter(node => node.type === "actor");
        if (!cases.length) return { ...data, nodes, edges, systemBoundary: { x: 360, y: 100, width: 900, height: 500 } };

        // Order related cases together by their actor sets while keeping the input order as a stable tie-breaker.
        const actorSets = new Map(cases.map(item => [item.id, new Set(edges.filter(edge =>
            (edge.source === item.id && actors.some(actor => actor.id === edge.target)) ||
            (edge.target === item.id && actors.some(actor => actor.id === edge.source))
        ).map(edge => edge.source === item.id ? edge.target : edge.source))]));
        const ordered = [];
        const remaining = cases.slice();
        while (remaining.length) {
            let selectedIndex = 0;
            if (ordered.length) {
                const previous = ordered[ordered.length - 1];
                let bestScore = -1;
                remaining.forEach((candidate, index) => {
                    const score = [...actorSets.get(previous.id)].filter(id => actorSets.get(candidate.id).has(id)).length;
                    if (score > bestScore) { bestScore = score; selectedIndex = index; }
                });
            }
            ordered.push(remaining.splice(selectedIndex, 1)[0]);
        }

        const columns = cases.length < 3 ? 1 : cases.length <= 10 ? 2 : 3;
        const rows = Math.ceil(cases.length / columns);
        const columnWidth = 445;
        const rowGap = 44;
        const rowHeights = Array.from({ length: rows }, (_, row) => Math.max(...ordered.filter((_, index) => index % rows === row).map(item => useCaseDimensions(item).height)));
        const rowOffsets = [];
        let rowOffset = 0;
        rowHeights.forEach(height => { rowOffsets.push(rowOffset); rowOffset += height + rowGap; });
        const boundary = { x: 360, y: 100, width: columns * columnWidth + 90, height: Math.max(360, 130 + rowOffset - rowGap) };
        const columnActorTotals = Array.from({ length: columns }, () => new Map());
        ordered.forEach((item, index) => {
            const column = Math.floor(index / rows);
            const row = index % rows;
            item.x = boundary.x + 225 + column * columnWidth;
            item.y = boundary.y + 76 + rowOffsets[row] + rowHeights[row] / 2;
            for (const actorId of actorSets.get(item.id)) columnActorTotals[column].set(actorId, (columnActorTotals[column].get(actorId) || 0) + 1);
        });

        const actorColumns = new Map();
        actors.forEach((actor, actorIndex) => {
            const counts = columnActorTotals.map(map => map.get(actor.id) || 0);
            const preferredColumn = counts.indexOf(Math.max(...counts));
            const tiedAcrossColumns = Math.max(...counts) > 0 && counts.every(count => count === Math.max(...counts));
            const side = tiedAcrossColumns ? (actorIndex % 2 ? "right" : "left") : preferredColumn < columns / 2 ? "left" : "right";
            actorColumns.set(actor.id, side);
            const related = ordered.filter(item => actorSets.get(item.id).has(actor.id));
            const averageY = related.length ? related.reduce((sum, item) => sum + item.y, 0) / related.length : boundary.y + boundary.height / 2;
            actor.x = side === "left" ? boundary.x - 145 : boundary.x + boundary.width + 145;
            actor.y = averageY;
        });
        for (const side of ["left", "right"]) {
            const sideActors = actors.filter(actor => actorColumns.get(actor.id) === side).sort((a, b) => a.y - b.y);
            sideActors.forEach((actor, index) => {
                actor.y = Math.max(boundary.y + 60 + index * 205, actor.y);
            });
            for (let index = 1; index < sideActors.length; index++) sideActors[index].y = Math.max(sideActors[index].y, sideActors[index - 1].y + 205);
        }
        return { ...data, nodes, edges, systemBoundary: boundary };
    }

    function layoutActivity(data) {
        const nodes = (data.nodes || []).map(node => ({ ...node }));
        const edges = data.edges || [];
        const rank = new Map(nodes.map(node => [node.id, 0]));
        const originalOrder = new Map(nodes.map((node, index) => [node.id, index]));
        for (let pass = 0; pass < nodes.length; pass++) {
            let changed = false;
            for (const edge of edges) {
                if (!rank.has(edge.source) || !rank.has(edge.target)) continue;
                // Backward edges represent loops and stay routed as returns without affecting layer depth.
                if (originalOrder.get(edge.target) <= originalOrder.get(edge.source)) continue;
                const next = rank.get(edge.source) + 1;
                if (next > rank.get(edge.target)) { rank.set(edge.target, next); changed = true; }
            }
            if (!changed) break;
        }
        const layers = new Map();
        nodes.forEach(node => {
            const value = rank.get(node.id) || 0;
            if (!layers.has(value)) layers.set(value, []);
            layers.get(value).push(node);
        });
        const orderedLayers = [...layers.entries()].sort((a, b) => a[0] - b[0]);
        let nextTop = 54;
        for (const [, layer] of orderedLayers) {
            const dimensions = layer.map(activityNodeDimensions);
            const layerHeight = Math.max(...dimensions.map(size => size.height));
            const layerWidth = dimensions.reduce((total, size) => total + size.width, 0) + Math.max(0, layer.length - 1) * 72;
            const y = nextTop + layerHeight / 2;
            let x = 520 - layerWidth / 2;
            layer.forEach((node, index) => {
                node.x = x + dimensions[index].width / 2;
                node.y = y;
                x += dimensions[index].width + 72;
            });
            nextTop += layerHeight + 48;
        }
        return { ...data, nodes };
    }

    function layoutObject(data) {
        const nodes = (data.nodes || []).map(node => ({ ...node }));
        const objects = nodes.filter(node => node.type === "object");
        if (!objects.length) return { ...data, nodes };
        const edges = (data.edges || []).filter(edge => objects.some(node => node.id === edge.source) && objects.some(node => node.id === edge.target));
        const adjacency = new Map(objects.map(node => [node.id, new Set()]));
        edges.forEach(edge => { adjacency.get(edge.source).add(edge.target); adjacency.get(edge.target).add(edge.source); });
        const pairKey = edge => [edge.source, edge.target].sort().join("\u0000");
        const uniquePairs = new Map(edges.map(edge => [pairKey(edge), edge]));
        const isPath = objects.length >= 2 && uniquePairs.size === objects.length - 1 && objects.every(node => adjacency.get(node.id).size <= 2) && objects.filter(node => adjacency.get(node.id).size === 1).length === 2;
        if (isPath) {
            const first = objects.find(node => adjacency.get(node.id).size === 1);
            const ordered = [first];
            const visited = new Set([first.id]);
            while (ordered.length < objects.length) {
                const current = ordered.at(-1);
                const nextId = [...adjacency.get(current.id)].find(id => !visited.has(id));
                if (!nextId) break;
                visited.add(nextId);
                ordered.push(objects.find(node => node.id === nextId));
            }
            if (ordered.length === objects.length) {
                const sizes = ordered.map(objectDimensions);
                const gaps = ordered.slice(0, -1).map((node, index) => {
                    const key = [node.id, ordered[index + 1].id].sort().join("\u0000");
                    const pairEdges = edges.filter(edge => pairKey(edge) === key);
                    const widestLabel = pairEdges.reduce((width, edge) => {
                        const lines = wrapLabel(String(edge.label || ""), 24);
                        return Math.max(width, edge.label ? Math.max(58, Math.max(...lines.map(line => line.length), 1) * 8 + 16) : 0);
                    }, 0);
                    return Math.max(96, widestLabel + 40);
                });
                const maxRowWidth = 1400;
                const rows = [];
                let row = [0];
                let rowWidth = sizes[0].width;
                for (let index = 1; index < ordered.length; index++) {
                    const nextWidth = rowWidth + gaps[index - 1] + sizes[index].width;
                    if (row.length > 1 && nextWidth > maxRowWidth) {
                        rows.push(row);
                        row = [index];
                        rowWidth = sizes[index].width;
                    } else {
                        row.push(index);
                        rowWidth = nextWidth;
                    }
                }
                rows.push(row);
                const rowHeights = rows.map(indices => Math.max(...indices.map(index => sizes[index].height)));
                const totalHeight = rowHeights.reduce((sum, height) => sum + height, 0) + Math.max(0, rows.length - 1) * 116;
                let y = -totalHeight / 2;
                rows.forEach((indices, rowIndex) => {
                    const rowHeight = rowHeights[rowIndex];
                    if (rowIndex === 0) {
                        const width = indices.reduce((sum, index) => sum + sizes[index].width, 0) + indices.slice(0, -1).reduce((sum, index) => sum + gaps[index], 0);
                        let x = -width / 2;
                        indices.forEach((index, position) => {
                            ordered[index].x = x + sizes[index].width / 2;
                            ordered[index].y = y + rowHeight / 2;
                            x += sizes[index].width + (gaps[index] || 0);
                        });
                    } else {
                        const previousRow = rows[rowIndex - 1];
                        const entryIndex = indices[0];
                        const direction = rowIndex % 2 ? -1 : 1;
                        let x = ordered[previousRow.at(-1)].x;
                        ordered[entryIndex].x = x;
                        ordered[entryIndex].y = y + rowHeight / 2;
                        for (let position = 1; position < indices.length; position++) {
                            const previousIndex = indices[position - 1];
                            const index = indices[position];
                            x += direction * ((sizes[previousIndex].width + sizes[index].width) / 2 + gaps[previousIndex]);
                            ordered[index].x = x;
                            ordered[index].y = y + rowHeight / 2;
                        }
                    }
                    y += rowHeight + 116;
                });
                const left = Math.min(...ordered.map((node, index) => node.x - sizes[index].width / 2));
                const right = Math.max(...ordered.map((node, index) => node.x + sizes[index].width / 2));
                const centerX = (left + right) / 2;
                ordered.forEach(node => { node.x -= centerX; });
                return { ...data, nodes, objectGrid: { columns: Math.max(...rows.map(group => group.length)), rows: rows.length, arrangement: "path" } };
            }
        }
        const hub = objects.slice().sort((a, b) => adjacency.get(b.id).size - adjacency.get(a.id).size)[0];
        if (objects.length >= 3 && adjacency.get(hub.id).size === objects.length - 1) {
            const neighbors = objects.filter(node => adjacency.get(hub.id).has(node.id));
            const directions = neighbors.length === 2
                ? ["left", "bottom"]
                : neighbors.length === 3
                    ? ["left", "bottom", "right"]
                    : ["left", "bottom", "right", "top"];
            hub.x = 0;
            hub.y = 0;
            neighbors.forEach((node, index) => {
                const direction = directions[index];
                const hubSize = objectDimensions(hub);
                const nodeSize = objectDimensions(node);
                const pairLabels = edges.filter(candidate => candidate.source === hub.id && candidate.target === node.id || candidate.target === hub.id && candidate.source === node.id).map(candidate => String(candidate.label || "").trim()).filter(Boolean);
                const labelWidth = pairLabels.length ? Math.max(...pairLabels.map(label => Math.max(58, Math.max(...wrapLabel(label, 24).map(line => line.length), 1) * 8 + 16))) : 0;
                const gap = Math.max(116, labelWidth + 36);
                if (direction === "left") { node.x = -(hubSize.width + nodeSize.width) / 2 - gap; node.y = 0; }
                if (direction === "right") { node.x = (hubSize.width + nodeSize.width) / 2 + gap; node.y = 0; }
                if (direction === "top") { node.x = 0; node.y = -(hubSize.height + nodeSize.height) / 2 - Math.max(108, labelWidth + 34); }
                if (direction === "bottom") { node.x = 0; node.y = (hubSize.height + nodeSize.height) / 2 + Math.max(108, labelWidth + 34); }
            });
            return { ...data, nodes, objectGrid: { columns: neighbors.length, rows: 2, hubId: hub.id } };
        }
        const remaining = new Set(objects.map(node => node.id));
        const byId = new Map(objects.map(node => [node.id, node]));
        const ordered = [];
        while (remaining.size) {
            const root = [...remaining].sort((a, b) => adjacency.get(b).size - adjacency.get(a).size)[0];
            const queue = [root];
            remaining.delete(root);
            while (queue.length) {
                const current = queue.shift();
                ordered.push(byId.get(current));
                const neighbors = [...adjacency.get(current)].filter(id => remaining.has(id)).sort((a, b) => adjacency.get(b).size - adjacency.get(a).size);
                neighbors.forEach(id => { remaining.delete(id); queue.push(id); });
            }
        }
        const columns = Math.min(objects.length, 4, Math.max(1, Math.ceil(Math.sqrt(objects.length * 1.15))));
        const rows = Math.ceil(objects.length / columns);
        const rowNodes = Array.from({ length: rows }, (_, row) => ordered.slice(row * columns, (row + 1) * columns));
        const rowHeights = rowNodes.map(row => Math.max(...row.map(node => objectDimensions(node).height)));
        let y = 64;
        rowNodes.forEach((row, rowIndex) => {
            const widths = row.map(node => objectDimensions(node).width);
            let x = 64;
            row.forEach((node, index) => {
                node.x = x + widths[index] / 2;
                node.y = y + rowHeights[rowIndex] / 2;
                x += widths[index] + 128;
            });
            y += rowHeights[rowIndex] + 116;
        });
        return { ...data, nodes: nodes.map(node => byId.get(node.id) || node), objectGrid: { columns, rows } };
    }

    function getUseCaseBounds(data) {
        const boundary = data.systemBoundary || { x: 360, y: 100, width: 900, height: 500 };
        const boxes = [
            { left: boundary.x, right: boundary.x + boundary.width, top: boundary.y, bottom: boundary.y + boundary.height }
        ];
        for (const node of data.nodes || []) {
            const dimensions = useCaseDimensions(node);
            boxes.push({
                left: node.x - dimensions.width / 2,
                right: node.x + dimensions.width / 2,
                top: node.y - dimensions.height / 2,
                bottom: node.y + dimensions.height / 2
            });
        }
        for (const edge of data.edges || []) {
            const source = (data.nodes || []).find(node => node.id === edge.source);
            const target = (data.nodes || []).find(node => node.id === edge.target);
            if (!source || !target) continue;
            const route = edge.layoutRoute || useCaseAssociationRoute(source, target) || {
                points: [source, target],
                labelPoint: { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }
            };
            for (const point of route.points || []) {
                boxes.push({ left: point.x - 12, right: point.x + 12, top: point.y - 12, bottom: point.y + 12 });
            }
            const displayLabel = /include/i.test(String(edge.label || "")) ? "<<include>>" : /extend/i.test(String(edge.label || "")) ? "<<extend>>" : String(edge.label || "").trim();
            if (!displayLabel) continue;
            const point = edge.layoutLabel || route.labelPoint;
            const lines = wrapLabel(displayLabel, 24);
            const width = /include|extend/i.test(displayLabel) ? Math.max(112, Math.max(...lines.map(line => line.length), 1) * 8.2 + 28) : Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
            const height = Math.max(40, lines.length * 25 + 18);
            boxes.push({ left: point.x - width / 2, right: point.x + width / 2, top: point.y - 20, bottom: point.y - 20 + height });
        }
        const padding = 55;
        const left = Math.min(...boxes.map(box => box.left)) - padding;
        const right = Math.max(...boxes.map(box => box.right)) + padding;
        const top = Math.min(...boxes.map(box => box.top)) - padding;
        const bottom = Math.max(...boxes.map(box => box.bottom)) + padding;
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    return { wrapLabel, nodeDimensions, activityNodeDimensions, layoutContext, positionContextLabels, positionActivityBranchLabels, getBounds, contextRoute, routeIntersectsBox, useCaseDimensions, objectDimensions, useCaseAssociationRoute, layoutUseCase, layoutActivity, layoutObject, getUseCaseBounds };
});
