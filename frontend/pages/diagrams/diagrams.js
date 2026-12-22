window.IntelliSEProjectContextReady.then(async project => {
    if (!project) return;
    (async function () {
    const $ = id => document.getElementById(id);
    const ns = "http://www.w3.org/2000/svg";
    const api = window.IntelliSEApi;
    const layout = window.IntelliSEDiagramLayout;
    const diagramExport = window.IntelliSEDiagramExport;

    /* 1. Diagram Types */

    const diagramTypes = [
        { type: "context", title: "Context Diagram" },
        { type: "useCase", title: "Use Case Diagram" },
        { type: "activity", title: "Activity Diagram" },
        { type: "object", title: "Object Diagram" }
    ];

    let currentDiagramIndex = 0;
    let srsContent = "";
    let diagramData = null;
    let isGenerating = false;
    let selectedElement = null;
    let relationshipMode = false;
    let relationshipSource = null;
    let saveTimer = null;
    let selectedVersion = null;

    /* 2. Project Storage */

    const storedProject = getStoredData(
        "selectedIntelliSEProject", null
    );

    const selectedProject = storedProject
        ? projects.find(project =>
            String(project.id) === String(storedProject.id)
        )
        : null;

    const projectId = selectedProject
        ? String(selectedProject.id)
        : null;

    const approvedKey = `approvedSrs_${projectId}`;
    const draftKey = `srsDraft_${projectId}`;
    const requirementsKey = `approvedRequirements_${projectId}`;
    const currentRequirementsKey = `requirements_${projectId}`;

    function getDiagramKey(index = currentDiagramIndex) {
        return `diagramDraft_${projectId}_${diagramTypes[index].type}`;
    }

    function getApprovalKey(index = currentDiagramIndex) {
        return `approvedDiagram_${projectId}_${diagramTypes[index].type}`;
    }

    function getHistoryKey(index = currentDiagramIndex) {
        return `diagramHistory_${projectId}_${diagramTypes[index].type}`;
    }

    /* 3. SRS Validation */

    function checkSrsApproval() {
        const approved = getStoredData(approvedKey, null);
        const draft = getStoredData(draftKey, null);

        const requirements = getStoredData(
            requirementsKey, []
        );

        const current = getStoredData(
            currentRequirementsKey, []
        );

        const snapshot = JSON.stringify(requirements);

        const valid = Boolean(
            approved &&
            draft &&
            typeof approved.content === "string" &&
            approved.content.trim() &&
            approved.content === draft.content &&
            Array.isArray(requirements) &&
            requirements.length > 0 &&
            snapshot === JSON.stringify(current) &&
            approved.requirements === snapshot &&
            draft.requirements === snapshot
        );

        srsContent = valid ? approved.content : "";

        return valid;
    }

    /* 4. Approval State */

    function isApproved(index = currentDiagramIndex) {
        const approval = getStoredData(
            getApprovalKey(index), null
        );

        const saved = getStoredData(
            getDiagramKey(index), null
        );

        return Boolean(
            srsContent &&
            approval &&
            saved &&
            !isLegacySampleDiagram(saved.data, index) &&
            !isLegacySampleDiagram(approval.data, index) &&
            approval.srsContent === srsContent &&
            saved.srsContent === srsContent &&
            JSON.stringify(approval.data) ===
                JSON.stringify(saved.data)
        );
    }

    function isOutdated(index) {
        const saved = getStoredData(
            getDiagramKey(index), null
        );

        return Boolean(
            saved && saved.srsContent !== srsContent
        );
    }

    function canAccessDiagram(index) {
        for (let i = 0; i < index; i++) {
            if (!isApproved(i)) return false;
        }

        return true;
    }

    function allDiagramsApproved() {
        return diagramTypes.every(
            (_, index) => isApproved(index)
        );
    }

    /* 5. Project Information */

    function loadProjectInformation() {
        if (!currentUserEmail) {
            window.location.href = window.IntelliSERoutes.login;
            return false;
        }

        if (!selectedProject) {
            window.location.href = window.IntelliSERoutes.dashboard;
            return false;
        }

        $("diagramProjectName").textContent =
            selectedProject.projectName || "Untitled Project";

        $("diagramProjectDescription").textContent =
            selectedProject.projectDescription ||
            "No description available.";

        const approved = checkSrsApproval();

        $("diagramSrsStatus").textContent = approved
            ? "SRS Approved"
            : "SRS Not Approved";

        $("diagramSrsStatus").classList.toggle(
            "approved", approved
        );

        $("diagramLockedSection").hidden = approved;
        $("diagramGenerationSection").hidden = !approved;
        $("generateDiagramButton").disabled = !approved;

        if (!approved) {
            $("diagramEditorSection").hidden = true;
            $("diagramError").hidden = true;
        }

        return approved;
    }

    /* 6. Progress Interface */

    function updateDiagramInterface() {
        const diagram = diagramTypes[currentDiagramIndex];

        $("diagramTitle").textContent = diagram.title;

        $("diagramDescription").textContent =
            `Generate, review, and refine your project's ${diagram.title.toLowerCase()}.`;

        $("diagramGenerationTitle").textContent =
            `Generate Your ${diagram.title}`;

        $("generateDiagramButton").textContent =
            `Generate ${diagram.title}`;

        $("diagramEditorTitle").textContent = diagram.title;

        $("diagramProgressText").textContent =
            `${currentDiagramIndex + 1} of ${diagramTypes.length}`;

        document.querySelectorAll(".diagram-step")
            .forEach((step, index) => {
                step.classList.toggle(
                    "active",
                    index === currentDiagramIndex
                );

                step.classList.toggle(
                    "completed", isApproved(index)
                );

                step.classList.toggle(
                    "outdated", isOutdated(index)
                );

                step.disabled =
                    isGenerating || !canAccessDiagram(index);
            });
    }

    /* 7. AI Diagram Generation */

    async function syncApprovedSrs() {
        const source = await api.request(`/api/projects/${encodeURIComponent(projectId)}/srs`);
        if (!source?.isApproved || !source.latestApprovedVersion || !source.draft?.content || !Array.isArray(source.requirements) || !source.requirements.length) {
            throw new Error("Approve the current SRS and its requirements before generating diagrams.");
        }
        const requirementsSnapshot = JSON.stringify(source.requirements);
        localStorage.setItem(requirementsKey, requirementsSnapshot);
        localStorage.setItem(currentRequirementsKey, requirementsSnapshot);
        localStorage.setItem(approvedKey, JSON.stringify({ content: source.draft.content, requirements: requirementsSnapshot, version: source.latestApprovedVersion, requirementsVersion: source.requirementsVersionNumber }));
        localStorage.setItem(draftKey, JSON.stringify({ content: source.draft.content, requirements: requirementsSnapshot }));
        srsContent = source.draft.content;
        return source;
    }

    function distributeNodes(nodes, centerX = 400, centerY = 240, radiusX = 290, radiusY = 175) {
        return nodes.map((node, index) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * index / Math.max(1, nodes.length));
            return { ...node, x: Math.round(centerX + Math.cos(angle) * radiusX), y: Math.round(centerY + Math.sin(angle) * radiusY) };
        });
    }

    function groupContextEdges(edges) {
        const grouped = new Map();
        for (const edge of edges || []) {
            const key = `${edge.source}\u0000${edge.target}`;
            const group = grouped.get(key) || { id: edge.id, source: edge.source, target: edge.target, labels: [] };
            if (edge.label && !group.labels.includes(edge.label)) group.labels.push(edge.label);
            grouped.set(key, group);
        }
        return [...grouped.values()].map(edge => ({ id: edge.id, source: edge.source, target: edge.target, label: edge.labels.join("; ") }));
    }

    function normalizeDiagramForDisplay(data, index = currentDiagramIndex) {
        const normalized = JSON.parse(JSON.stringify(data));
        if (diagramTypes[index]?.type === "context") normalized.edges = groupContextEdges(normalized.edges);
        return diagramTypes[index]?.type === "context" ? layout.layoutContext(normalized) : normalized;
    }

    function toCanvasDiagram(type, result, projectName) {
        if (type === "context") {
            const entities = result.externalEntities || [];
            const positioned = entities.map(entity => ({ id: entity.id, label: entity.name, type: "entity" }));
            return layout.layoutContext({
                nodes: [{ id: "system", label: result.system?.name || projectName, type: "system", x: 400, y: 240 }, ...positioned],
                edges: groupContextEdges((result.dataFlows || []).map((flow, index) => ({ id: flow.id || `flow-${index + 1}`, source: flow.source, target: flow.target, label: flow.label })))
            });
        }
        if (type === "useCase") {
            const actors = result.actors || [];
            const cases = result.useCases || [];
            const nodes = actors.map((actor, index) => ({ id: actor.id, label: actor.name, type: "actor", x: index % 2 ? 700 : 100, y: Math.round(130 + Math.floor(index / 2) * 200) }));
            nodes.push(...cases.map((item, index) => ({ id: item.id, label: item.name, type: "useCase", x: 400, y: Math.round(55 + index * Math.min(380 / Math.max(1, cases.length - 1), 80)) })));
            const edges = cases.flatMap(item => (item.actorIds || []).map((actorId, index) => ({ id: `association-${item.id}-${actorId}-${index}`, source: actorId, target: item.id, label: "" })));
            edges.push(...(result.relationships || []).map((relationship, index) => ({ id: `relationship-${index + 1}`, source: relationship.source, target: relationship.target, label: relationship.relationshipType })));
            return { nodes, edges };
        }
        if (type === "activity") {
            const sourceNodes = result.nodes || [];
            const nodes = sourceNodes.map((item, index) => ({
                id: item.id,
                label: item.partition ? `${item.name} (${item.partition})` : item.name,
                type: ({ initial: "start", action: "activity", decision: "decision", merge: "activity", fork: "activity", join: "activity", activity_final: "end" })[item.nodeType] || "activity",
                x: item.nodeType === "decision" ? 400 : 400 + ((index % 3) - 1) * 150,
                y: Math.round(30 + index * (420 / Math.max(1, sourceNodes.length - 1)))
            }));
            return { nodes, edges: (result.flows || []).map((flow, index) => ({ id: `flow-${index + 1}`, source: flow.source, target: flow.target, label: flow.condition || "" })) };
        }
        const objects = result.objects || [];
        const nodes = distributeNodes(objects.map(item => ({ id: item.id, label: `${item.name} : ${item.className}`, type: "object" })));
        return { nodes, edges: (result.links || []).map((link, index) => ({ id: `link-${index + 1}`, source: link.source, target: link.target, label: link.label })) };
    }

    async function requestDiagram() {
        const type = diagramTypes[currentDiagramIndex].type;
        const generated = await api.request(`/api/projects/${encodeURIComponent(projectId)}/diagrams/${encodeURIComponent(type)}/generate`, { method: "POST", body: "{}" });
        return { ...toCanvasDiagram(type, generated.result, selectedProject.projectName || selectedProject.name || "Project"), srsVersionNumber: generated.srsVersionNumber };
    }

    function isLegacySampleDiagram(data, index = currentDiagramIndex) {
        if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) return false;
        const labels = data.nodes.map(node => String(node.label || "").toLowerCase());
        const flows = data.edges.map(edge => String(edge.label || "").toLowerCase());
        const hasLabels = (...values) => values.every(value => labels.includes(value.toLowerCase()));
        if (diagramTypes[index]?.type === "context") return hasLabels("Customer", "Payment Gateway") && flows.includes("order details") && flows.includes("payment request");
        if (diagramTypes[index]?.type === "useCase") return hasLabels("Customer", "Browse Products", "Place Order", "Make Payment");
        if (diagramTypes[index]?.type === "activity") return hasLabels("Browse Products", "Add to Cart", "Payment Valid?", "Retry Payment");
        if (diagramTypes[index]?.type === "object") return labels.some(label => label.includes("customer1 : customer")) && labels.some(label => label.includes("order1 : order")) && labels.some(label => label.includes("payment1 : payment"));
        return false;
    }

    /* 8. Generate Diagram */

    async function generateDiagram() {
        if (isGenerating) return;

        if (!checkSrsApproval()) {
            loadProjectInformation();
            return;
        }

        if (!canAccessDiagram(currentDiagramIndex)) return;
        if (isApproved()) return;

        isGenerating = true;

        $("diagramGenerationSection").hidden = true;
        $("diagramEditorSection").hidden = true;
        $("diagramError").hidden = true;
        $("diagramLoading").hidden = false;
        $("generateDiagramButton").disabled = true;

        updateDiagramInterface();

        try {
            const sourceSrs = srsContent;
            const generated = await requestDiagram();
            const latestSrs = await syncApprovedSrs();

            if (!checkSrsApproval() ||
                sourceSrs !== srsContent ||
                latestSrs.latestApprovedVersion !== generated.srsVersionNumber) {

                throw new Error(
                    "The SRS has changed. Please regenerate."
                );
            }

            diagramData = generated;

            saveDiagram();
            resetSelection();
            showDiagramEditor();

        } catch (error) {
            $("diagramErrorMessage").textContent =
                error.message;

            $("diagramError").hidden = false;

        } finally {
            isGenerating = false;

            $("diagramLoading").hidden = true;
            $("generateDiagramButton").disabled = false;

            updateDiagramInterface();
        }
    }

    /* 9. SVG Helpers */

    function svgElement(tag, attributes = {}) {
        const element = document.createElementNS(ns, tag);

        Object.entries(attributes).forEach(([key, value]) =>
            element.setAttribute(key, value)
        );

        return element;
    }

    function getNode(id) {
        return diagramData.nodes.find(node => node.id === id);
    }

    function getNodeSize(node) {
        if (node.type === "system" || node.type === "entity") {
            const size = layout.nodeDimensions(node);
            return { w: size.width, h: size.height };
        }
        switch (node.type) {
            case "system":
                return { w: 210, h: 84 };

            case "actor":
                return { w: 90, h: 110 };

            case "useCase":
                return { w: 190, h: 65 };

            case "decision":
                return { w: 160, h: 80 };

            case "start":
            case "end":
                return { w: 30, h: 30 };

            case "object":
                return { w: 200, h: 80 };

            default:
                return { w: 180, h: 60 };
        }
    }

    function boundary(node, other) {
        const { w, h } = getNodeSize(node);

        const dx = other.x - node.x;
        const dy = other.y - node.y;

        if (!dx && !dy) {
            return { x: node.x, y: node.y };
        }

        let scale;

        if (["useCase", "start", "end"].includes(node.type)) {
            scale = 1 / Math.sqrt(
                (dx / (w / 2)) ** 2 +
                (dy / (h / 2)) ** 2
            );

        } else if (node.type === "decision") {
            scale = 1 / (
                Math.abs(dx) / (w / 2) +
                Math.abs(dy) / (h / 2)
            );

        } else {
            scale = 1 / Math.max(
                Math.abs(dx) / (w / 2),
                Math.abs(dy) / (h / 2)
            );
        }

        return {
            x: node.x + dx * scale,
            y: node.y + dy * scale
        };
    }

    /* 10. Render Diagram */

    function renderDiagram(
        data,
        canvas = $("diagramCanvas"),
        readOnly = isApproved()
    ) {
        canvas.replaceChildren();

        const type = diagramTypes[currentDiagramIndex].type;
        const displayData = type === "context" ? layout.positionContextLabels(data) : data;
        const bounds = type === "context" ? layout.getBounds(displayData) : { x: 0, y: 0, width: 800, height: 480 };
        const svg = svgElement("svg", {
            viewBox: `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
            width: "100%"
        });
        if (type !== "context") svg.setAttribute("height", "480");
        else svg.style.height = "auto";

        svg.style.touchAction = "none";

        const defs = svgElement("defs");

        const markerId = canvas.id === "diagramCanvas"
            ? "diagramArrow"
            : "previewDiagramArrow";

        const marker = svgElement("marker", {
            id: markerId,
            markerWidth: 8,
            markerHeight: 8,
            refX: 8,
            refY: 4,
            orient: "auto"
        });

        marker.appendChild(svgElement("path", {
            d: "M0 0 L8 4 L0 8 Z",
            fill: "#9068bd"
        }));

        defs.appendChild(marker);
        svg.appendChild(defs);

        /* Use Case System Boundary */

        if (type === "useCase") {
            svg.appendChild(svgElement("rect", {
                x: 230,
                y: 15,
                width: 340,
                height: 455,
                rx: 8,
                fill: "#faf7fd",
                stroke: "#bca2d8",
                "stroke-dasharray": "5 4"
            }));
        }

        /* Relationships */

        displayData.edges.forEach(edge => {
            const source = displayData.nodes.find(
                node => node.id === edge.source
            );

            const target = displayData.nodes.find(
                node => node.id === edge.target
            );

            if (!source || !target) return;

            const route = type === "context" ? layout.contextRoute(edge, source, target, displayData.edges, displayData) : null;
            const start = route?.points[0] || boundary(source, target);
            const end = route?.points.at(-1) || boundary(target, source);

            const selected =
                !readOnly &&
                selectedElement?.kind === "edge" &&
                selectedElement.id === edge.id;

            const group = svgElement("g");

            group.style.cursor = readOnly
                ? "default"
                : "pointer";

            const pathData = route ? `M ${route.points.map(point => `${point.x} ${point.y}`).join(" L ")}` : null;
            const line = route
                ? svgElement("path", { d: pathData, fill: "none" })
                : svgElement("line", { x1: start.x, y1: start.y, x2: end.x, y2: end.y });
            line.setAttribute("stroke", selected ? "#58338c" : "#9068bd");
            line.setAttribute("stroke-width", selected ? 3.5 : route ? 2.5 : 2);
            line.setAttribute("stroke-linejoin", "round");
            if (type === "context" || type === "activity") line.setAttribute("marker-end", `url(#${markerId})`);

            const hit = route
                ? svgElement("path", { d: pathData, fill: "none", stroke: "transparent", "stroke-width": 18 })
                : svgElement("line", { x1: start.x, y1: start.y, x2: end.x, y2: end.y, stroke: "transparent", "stroke-width": 18 });
            const labelPoint = route?.labelPoint || {
                x: (start.x + end.x) / 2 - ((end.y - start.y) / (Math.hypot(end.x - start.x, end.y - start.y) || 1)) * 90,
                y: (start.y + end.y) / 2 + ((end.x - start.x) / (Math.hypot(end.x - start.x, end.y - start.y) || 1)) * 90 - 10
            };
            const label = svgElement("text", {
                x: labelPoint.x,
                y: labelPoint.y,
                "text-anchor": "middle",
                "font-size": type === "context" ? 13 : 13,
                "font-weight": type === "context" ? 550 : 400,
                fill: "#46266d",
                stroke: "#ffffff",
                "stroke-width": route ? 8 : 4,
                "stroke-linejoin": "round",
                "paint-order": "stroke"
            });

            const labelLines = layout.wrapLabel(String(edge.label || ""), type === "context" ? 28 : 26);
            labelLines.forEach((lineText, lineIndex) => {
                const tspan = svgElement("tspan", { x: label.getAttribute("x"), dy: lineIndex === 0 ? 0 : 17 });
                tspan.textContent = lineText;
                label.appendChild(tspan);
            });

            if (route && String(edge.label || "").trim()) {
                const maxLength = Math.max(...labelLines.map(lineText => lineText.length), 1);
                const boxWidth = Math.min(260, Math.max(138, maxLength * 7.5 + 22));
                const boxHeight = Math.max(28, labelLines.length * 17 + 12);
                group.append(line, hit, svgElement("rect", {
                    x: labelPoint.x - boxWidth / 2,
                    y: labelPoint.y - 13,
                    width: boxWidth,
                    height: boxHeight,
                    rx: 9,
                    fill: "#ffffff",
                    stroke: "#e2d5f0",
                    "stroke-width": 1.25
                }), label);
            } else {
                group.append(line, hit, label);
            }

            if (!readOnly) {
                group.addEventListener("click", event => {
                    event.stopPropagation();

                    if (relationshipMode || isApproved()) return;

                    selectedElement = {
                        kind: "edge",
                        id: edge.id
                    };

                    renderDiagram(diagramData);
                    updateEditorButtons();
                });
            }

            svg.appendChild(group);
        });

        /* Diagram Elements */

        displayData.nodes.forEach(node => {
            const group = svgElement("g");

            const { w, h } = getNodeSize(node);

            const selected =
                !readOnly &&
                selectedElement?.kind === "node" &&
                selectedElement.id === node.id;

            const stroke = selected ? "#4c267d" : "#9068bd";

            const fill = node.type === "system"
                ? "#9068bd"
                : "#f2eafa";

            const common = {
                fill,
                stroke,
                "stroke-width": selected ? 4 : 2
            };

            group.style.cursor = readOnly
                ? "default"
                : "grab";

            let shape;

            if (node.type === "useCase") {
                shape = svgElement("ellipse", {
                    ...common,
                    cx: node.x,
                    cy: node.y,
                    rx: w / 2,
                    ry: h / 2
                });

            } else if (node.type === "decision") {
                shape = svgElement("polygon", {
                    ...common,
                    points: [
                        `${node.x},${node.y - h / 2}`,
                        `${node.x + w / 2},${node.y}`,
                        `${node.x},${node.y + h / 2}`,
                        `${node.x - w / 2},${node.y}`
                    ].join(" ")
                });

            } else if (
                node.type === "start" ||
                node.type === "end"
            ) {
                shape = svgElement("circle", {
                    ...common,
                    cx: node.x,
                    cy: node.y,
                    r: 14,
                    fill: node.type === "start"
                        ? "#352747"
                        : "#ffffff"
                });

                group.appendChild(shape);

                if (node.type === "end") {
                    group.appendChild(svgElement("circle", {
                        cx: node.x,
                        cy: node.y,
                        r: 9,
                        fill: "#352747"
                    }));
                }

            } else if (node.type === "actor") {
                group.appendChild(svgElement("circle", {
                    cx: node.x,
                    cy: node.y - 35,
                    r: 13,
                    fill: "#f2eafa",
                    stroke,
                    "stroke-width": 2
                }));

                shape = svgElement("path", {
                    d: `
                        M${node.x} ${node.y - 22}
                        V${node.y + 12}
                        M${node.x - 25} ${node.y - 8}
                        H${node.x + 25}
                        M${node.x} ${node.y + 12}
                        L${node.x - 22} ${node.y + 38}
                        M${node.x} ${node.y + 12}
                        L${node.x + 22} ${node.y + 38}
                    `,
                    fill: "none",
                    stroke,
                    "stroke-width": 3
                });

            } else {
                shape = svgElement("rect", {
                    ...common,
                    x: node.x - w / 2,
                    y: node.y - h / 2,
                    width: w,
                    height: h,
                    rx: node.type === "object"
                        ? 0
                        : node.type === "entity" ? 8 : 20
                });
            }

            if (!["start", "end"].includes(node.type)) {
                group.appendChild(shape);

                const wrapped = layout.wrapLabel(node.label, ["system", "entity"].includes(node.type) ? 22 : 23);
                const lineHeight = ["system", "entity"].includes(node.type) ? 18 : 16;
                const startY = node.type === "actor"
                    ? node.y + 55 - ((wrapped.length - 1) * lineHeight) / 2
                    : node.y + 5 - ((wrapped.length - 1) * lineHeight) / 2;
                const text = svgElement("text", {
                    x: node.x,
                    y: startY,
                    "text-anchor": "middle",
                    "font-size": ["system", "entity"].includes(node.type) ? 14 : 13,
                    "font-weight": node.type === "system" ? 650 : 500,
                    fill: node.type === "system"
                        ? "#ffffff"
                        : "#352747",
                    "pointer-events": "none"
                });

                if (node.type === "object") {
                    text.setAttribute(
                        "text-decoration", "underline"
                    );
                }

                wrapped.forEach((lineText, lineIndex) => {
                    const tspan = svgElement("tspan", {
                        x: node.x,
                        dy: lineIndex === 0 ? 0 : lineHeight
                    });
                    tspan.textContent = lineText;
                    text.appendChild(tspan);
                });

                group.appendChild(text);
            }

            if (!readOnly) {
                group.addEventListener("pointerdown", event => {
                    if (event.button !== 0 || isApproved()) return;

                    event.stopPropagation();

                    if (relationshipMode) {
                        handleRelationshipSelection(node.id);
                        return;
                    }

                    selectedElement = {
                        kind: "node",
                        id: node.id
                    };

                    startDragging(event, svg, node);
                });
            }

            svg.appendChild(group);
        });

        if (!readOnly) {
            svg.addEventListener("pointerdown", event => {
                if (event.target === svg) {
                    resetSelection();
                    renderDiagram(diagramData);
                    updateEditorButtons();
                }
            });
        }

        canvas.appendChild(svg);
    }

    /* 11. Drag and Drop */

    function startDragging(event, svg, node) {
        event.preventDefault();

        const matrix = svg.getScreenCTM();

        if (!matrix) return;

        const inverse = matrix.inverse();

        const start = new DOMPoint(
            event.clientX, event.clientY
        ).matrixTransform(inverse);

        const offsetX = start.x - node.x;
        const offsetY = start.y - node.y;
        const viewBox = svg.viewBox.baseVal;
        const minX = viewBox.x;
        const minY = viewBox.y;
        const maxX = viewBox.x + viewBox.width;
        const maxY = viewBox.y + viewBox.height;

        const { w, h } = getNodeSize(node);
        const pointerId = event.pointerId;

        renderDiagram(diagramData);
        updateEditorButtons();

        function move(e) {
            if (e.pointerId !== pointerId) return;

            const point = new DOMPoint(
                e.clientX, e.clientY
            ).matrixTransform(inverse);

            node.x = Math.max(
                minX + w / 2,
                Math.min(maxX - w / 2, point.x - offsetX)
            );

            node.y = Math.max(
                minY + h / 2,
                Math.min(maxY - h / 2, point.y - offsetY)
            );

            renderDiagram(diagramData);
        }

        function stop(e) {
            if (e.pointerId !== pointerId) return;

            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", stop);
            window.removeEventListener("pointercancel", stop);

            saveDiagram();
        }

        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
    }

    /* 12. Add Element */

    async function addElement() {
        if (!diagramData || isApproved()) return;

        const type = diagramTypes[currentDiagramIndex].type;

        const availableTypes = {
            context: ["entity", "system"],
            useCase: ["actor", "useCase"],
            activity: ["activity", "decision", "start", "end"],
            object: ["object"]
        };

        const options = availableTypes[type];

        let elementType = options[0];

        if (options.length > 1) {
            const input = await window.IntelliSEFeedback.promptInline(
                `Element type: ${options.join(", ")}`,
                options[0], { label: "Element type", acceptText: "Continue" }
            );

            if (input === null) return;

            elementType = options.find(option =>
                option.toLowerCase() === input.trim().toLowerCase()
            );

            if (!elementType) {
                window.IntelliSEFeedback.showToast("Invalid element type.", "error");
                return;
            }
        }

        const label = await window.IntelliSEFeedback.promptInline("Enter element name:", "", { label: "Element name", acceptText: "Add" });

        if (!label || !label.trim()) return;

        const node = {
            id: crypto.randomUUID(),
            label: label.trim(),
            type: elementType,
            x: 250,
            y: 250
        };

        diagramData.nodes.push(node);

        selectedElement = {
            kind: "node",
            id: node.id
        };

        refreshEditor();
    }

    /* 13. Add Relationship */

    function addRelationship() {
        if (!diagramData || isApproved()) return;

        if (diagramData.nodes.length < 2) {
            window.IntelliSEFeedback.showToast("Add at least two elements first.", "warning");
            return;
        }

        if (relationshipMode) {
            resetSelection();
            renderDiagram(diagramData);
            updateEditorButtons();
            return;
        }

        relationshipMode = true;
        relationshipSource = null;
        selectedElement = null;

        $("diagramEditorMode").textContent =
            "Select the source element";

        renderDiagram(diagramData);
        updateEditorButtons();
    }

    async function handleRelationshipSelection(nodeId) {
        if (!relationshipSource) {
            relationshipSource = nodeId;

            selectedElement = {
                kind: "node",
                id: nodeId
            };

            $("diagramEditorMode").textContent =
                "Select the target element";

            renderDiagram(diagramData);
            return;
        }

        if (relationshipSource === nodeId) {
            window.IntelliSEFeedback.showToast("Select a different element.", "warning");
            return;
        }

        const label = await window.IntelliSEFeedback.promptInline("Enter relationship name:", "", { label: "Relationship name", acceptText: "Add" });

        if (label !== null) {
            diagramData.edges.push({
                id: crypto.randomUUID(),
                source: relationshipSource,
                target: nodeId,
                label: label.trim()
            });
        }

        resetSelection();
        refreshEditor();
    }

    /* 14. Edit Element */

    async function editSelectedElement() {
        if (!selectedElement || isApproved()) return;

        const collection = selectedElement.kind === "node"
            ? diagramData.nodes
            : diagramData.edges;

        const item = collection.find(
            element => element.id === selectedElement.id
        );

        if (!item) return;

        const label = await window.IntelliSEFeedback.promptInline("Edit name:", item.label, { label: "Name", acceptText: "Save" });

        if (label === null) return;

        if (selectedElement.kind === "node" &&
            !label.trim()) return;

        item.label = label.trim();

        refreshEditor();
    }

    /* 15. Delete Element */

    async function deleteSelectedElement() {
        if (!selectedElement || isApproved()) return;

        if (!await window.IntelliSEFeedback.confirmInline("Delete the selected item? Any relationships connected to it will also be removed.", { acceptText: "Delete", danger: true })) return;

        const id = selectedElement.id;

        if (selectedElement.kind === "node") {
            diagramData.nodes = diagramData.nodes.filter(
                node => node.id !== id
            );

            diagramData.edges = diagramData.edges.filter(
                edge => edge.source !== id && edge.target !== id
            );

        } else {
            diagramData.edges = diagramData.edges.filter(
                edge => edge.id !== id
            );
        }

        resetSelection();
        refreshEditor();
    }

    /* 16. Consistency Warning */

    function getConsistencyWarnings() {
        if (!diagramData) return [];

        const warnings = [];
        const type = diagramTypes[currentDiagramIndex].type;

        const nodes = diagramData.nodes;
        const edges = diagramData.edges;

        const hasType = type =>
            nodes.some(node => node.type === type);

        if (nodes.length === 0) {
            warnings.push(
                "The diagram contains no elements."
            );
        }

        if (edges.length === 0) {
            warnings.push(
                "The diagram contains no relationships."
            );
        }

        const nodeIds = new Set(
            nodes.map(node => node.id)
        );

        const invalidEdges = edges.filter(edge =>
            !nodeIds.has(edge.source) ||
            !nodeIds.has(edge.target)
        );

        if (invalidEdges.length > 0) {
            warnings.push(
                "Some relationships reference missing elements."
            );
        }

        const disconnectedNodes = nodes.filter(node =>
            !edges.some(edge =>
                edge.source === node.id ||
                edge.target === node.id
            )
        );

        if (disconnectedNodes.length > 0) {
            warnings.push(
                "Disconnected elements: " +
                disconnectedNodes.map(node => node.label).join(", ")
            );
        }

        if (type === "context") {
            const systems = nodes.filter(
                node => node.type === "system"
            );

            if (systems.length !== 1) {
                warnings.push(
                    "A context diagram should contain one central system."
                );
            }

            if (!hasType("entity")) {
                warnings.push(
                    "No external entities were found."
                );
            }
        }

        if (type === "useCase") {
            if (!hasType("actor")) {
                warnings.push("No actors were found.");
            }

            if (!hasType("useCase")) {
                warnings.push("No use cases were found.");
            }
        }

        if (type === "activity") {
            if (!hasType("start")) {
                warnings.push(
                    "The activity diagram has no initial node."
                );
            }

            if (!hasType("end")) {
                warnings.push(
                    "The activity diagram has no final node."
                );
            }

            if (!hasType("activity")) {
                warnings.push(
                    "No activities were found."
                );
            }
        }

        if (type === "object") {
            if (!hasType("object")) {
                warnings.push(
                    "No object instances were found."
                );
            }
        }

        return warnings;
    }

    function validateDiagramConsistency() {
        const warning = $("diagramConsistencyWarning");
        const message = $("diagramWarningMessage");

        const warnings = getConsistencyWarnings();

        message.style.whiteSpace = "pre-line";
        message.style.lineHeight = "1.8";

        warning.hidden = warnings.length === 0;

        warning.style.display = warnings.length > 0
            ? "block"
            : "none";

        message.textContent = warnings.join("\n");

        return warnings;
    }

    /* 17. Editor State */

    function resetSelection() {
        selectedElement = null;
        relationshipMode = false;
        relationshipSource = null;

        $("diagramEditorMode").textContent =
            isApproved() ? "Read Only" : "Editable";
    }

    function updateEditorButtons() {
        validateDiagramConsistency();

        const editable = Boolean(
            diagramData && !isApproved()
        );

        $("addElementButton").disabled =
            !editable || relationshipMode;

        $("addRelationshipButton").disabled = !editable;

        $("addRelationshipButton").textContent =
            relationshipMode
                ? "Cancel Relationship"
                : "Add Relationship";

        $("editElementButton").disabled =
            !editable || !selectedElement || relationshipMode;

        $("deleteElementButton").disabled =
            !editable || !selectedElement || relationshipMode;

        $("regenerateDiagramButton").disabled = !editable;

        $("approveDiagramButton").disabled =
            !diagramData ||
            (!isApproved() && !diagramData.nodes.length);

        $("exportDiagramPngButton").disabled = !diagramData;
        $("exportDiagramPdfButton").disabled = !diagramData;

        $("approveDiagramButton").textContent =
            isApproved() ? "Continue" : "Approve & Continue";

       if (
    currentDiagramIndex === diagramTypes.length - 1 &&
    allDiagramsApproved()
) {
    $("approveDiagramButton").disabled = false;

    $("approveDiagramButton").textContent =
        "Continue to Methodology";
}
}
    function refreshEditor() {
        if (diagramTypes[currentDiagramIndex].type === "context") {
            diagramData = layout.layoutContext(diagramData);
        }
        renderDiagram(diagramData);
        updateEditorButtons();
        saveDiagram();
    }

    function exportFilename(extension) {
        const projectName = String(selectedProject.projectName || selectedProject.name || "Project")
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
            .replace(/\s+/g, " ")
            .trim();
        const title = diagramTypes[currentDiagramIndex].title.replace(/\s+/g, "-");
        return `${projectName}-${title}.${extension}`;
    }

    async function exportDiagram(format) {
        if (!diagramData) return;
        const button = $(format === "png" ? "exportDiagramPngButton" : "exportDiagramPdfButton");
        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = format === "png" ? "Preparing PNG…" : "Preparing PDF…";
        try {
            const svg = $("diagramCanvas").querySelector("svg");
            const blob = format === "png"
                ? await diagramExport.createPngBlob(svg)
                : await diagramExport.createPdfBlob(svg);
            diagramExport.download(blob, exportFilename(format));
            window.IntelliSEFeedback.showToast(`The diagram ${format.toUpperCase()} was downloaded.`, "success");
        } catch (error) {
            console.error(error);
            window.IntelliSEFeedback.showToast(`Unable to export the diagram as ${format.toUpperCase()}.`, "error");
        } finally {
            button.textContent = originalText;
            button.disabled = !diagramData;
        }
    }

    function showDiagramEditor() {
        const approved = isApproved();

        $("diagramGenerationSection").hidden = true;
        $("diagramEditorSection").hidden = false;

        $("diagramStatus").textContent =
            approved ? "Approved" : "Draft";

        const approval = getStoredData(
            getApprovalKey(), null
        );

        const history = getVersionHistory();

        const currentVersion = approval
            ? history.find(version =>
                version.approvedAt === approval.approvedAt &&
                version.srsContent === approval.srsContent &&
                JSON.stringify(version.data) ===
                    JSON.stringify(approval.data)
            )
            : null;

        $("diagramVersionNumber").textContent =
            approved
                ? `Version ${currentVersion?.version || 1}`
                : "Unapproved Draft";

        $("diagramEditorMode").textContent =
            approved ? "Read Only" : "Editable";

        renderDiagram(diagramData);
        updateEditorButtons();
    }

    /* 18. Auto-save */

    function saveDiagram() {
        if (!diagramData) return false;

        const status = $("diagramSaveStatus");

        clearTimeout(saveTimer);

        status.textContent = "Saving...";

        try {
            localStorage.setItem(
                getDiagramKey(),
                JSON.stringify({
                    data: diagramData,
                    srsContent,
                    updatedAt: new Date().toISOString()
                })
            );

            saveTimer = setTimeout(() => {
                status.textContent = "All changes saved";
            }, 300);

            return true;

        } catch (error) {
            status.textContent = "Save failed";
            console.error(error);

            return false;
        }
    }

    /* 19. Load Saved Diagram */

    function loadSavedDiagram() {
        const saved = getStoredData(
            getDiagramKey(), null
        );

        if (
            !saved ||
            saved.srsContent !== srsContent ||
            isLegacySampleDiagram(saved.data, currentDiagramIndex) ||
            !Array.isArray(saved.data?.nodes) ||
            !Array.isArray(saved.data?.edges)
        ) {
            return false;
        }

        diagramData = normalizeDiagramForDisplay(saved.data, currentDiagramIndex);
        if (!isApproved()) saveDiagram();

        resetSelection();
        showDiagramEditor();

        $("diagramSaveStatus").textContent =
            "All changes saved";

        return true;
    }

    /* 20. Navigate Between Diagrams */

    function openDiagram(index) {
        if (isGenerating || !checkSrsApproval()) return;

        if (!canAccessDiagram(index)) return;

        clearTimeout(saveTimer);

        currentDiagramIndex = index;
        diagramData = null;
        selectedVersion = null;

        resetSelection();

        $("diagramEditorSection").hidden = true;
        $("diagramError").hidden = true;
        $("diagramLoading").hidden = true;
        $("diagramGenerationSection").hidden = false;
        $("diagramApprovalMessage").textContent = "";
        $("diagramSaveStatus").textContent = "";

        updateDiagramInterface();

        if (!loadSavedDiagram() && isOutdated(index)) {
            $("diagramGenerationTitle").textContent =
                "Regenerate Outdated Diagram";
        }
    }

    /* 21. Version History */

    function getVersionHistory(index = currentDiagramIndex) {
        const stored = getStoredData(
            getHistoryKey(index), []
        );

        const history = Array.isArray(stored)
            ? stored
            : [];

        const approval = getStoredData(
            getApprovalKey(index), null
        );

        /* Preserve approvals created before Version History */

        if (
            approval &&
            approval.approvedAt &&
            !history.some(version =>
                version.approvedAt === approval.approvedAt &&
                version.srsContent === approval.srsContent &&
                JSON.stringify(version.data) ===
                    JSON.stringify(approval.data)
            )
        ) {
            history.push({
                ...approval,
                version: history.length + 1
            });

            try {
                localStorage.setItem(
                    getHistoryKey(index),
                    JSON.stringify(history)
                );

            } catch (error) {
                console.error(error);
            }
        }

        return history;
    }

    function saveApprovedVersion() {
        const history = getVersionHistory();

        const version = {
            version: history.length + 1,
            data: JSON.parse(JSON.stringify(diagramData)),
            srsContent,
            approvedAt: new Date().toISOString()
        };

        const previousHistory = localStorage.getItem(
            getHistoryKey()
        );

        history.push(version);

        localStorage.setItem(
            getHistoryKey(),
            JSON.stringify(history)
        );

        try {
            localStorage.setItem(
                getApprovalKey(),
                JSON.stringify(version)
            );

        } catch (error) {
            if (previousHistory === null) {
                localStorage.removeItem(getHistoryKey());

            } else {
                localStorage.setItem(
                    getHistoryKey(),
                    previousHistory
                );
            }

            throw error;
        }

        return version;
    }

    function openVersionHistory() {
        const history = getVersionHistory();
        const list = $("diagramVersionsList");

        const approval = getStoredData(
            getApprovalKey(), null
        );

        list.replaceChildren();

        if (!history.length) {
            const empty = document.createElement("p");

            empty.textContent =
                "No approved versions available.";

            list.appendChild(empty);
        }

        [...history].reverse().forEach(version => {
            const item = document.createElement("div");
            item.className = "srs-version-item";

            const title = document.createElement("h3");

            title.textContent =
                `Version ${version.version}`;

            const date = document.createElement("p");

            date.textContent =
                `Approved: ${new Date(version.approvedAt)
                    .toLocaleString("en-US")}`;

            const status = document.createElement("p");

            const current = Boolean(
                approval &&
                approval.approvedAt === version.approvedAt &&
                approval.srsContent === version.srsContent &&
                JSON.stringify(approval.data) ===
                    JSON.stringify(version.data)
            );

            status.textContent =
                current ? "Current Version" : "Previous Version";

            if (version.srsContent !== srsContent) {
                status.textContent += " - Outdated SRS";
            }

            const button = document.createElement("button");

            button.type = "button";
            button.className = "secondary-button";
            button.textContent = "View Version";

            button.addEventListener("click", () => {
                previewVersion(version);
            });

            item.append(title, date, status, button);
            list.appendChild(item);
        });

        $("diagramVersionHistoryDialog").showModal();
    }

    function previewVersion(version) {
        selectedVersion = version;

        $("diagramVersionPreviewTitle").textContent =
            `${diagramTypes[currentDiagramIndex].title} - Version ${version.version}${isLegacySampleDiagram(version.data) ? " · Legacy sample" : ""}`;

        renderDiagram(
            normalizeDiagramForDisplay(version.data),
            $("diagramVersionPreviewContent"),
            true
        );

        $("restoreDiagramVersionButton").disabled =
            version.srsContent !== srsContent || isLegacySampleDiagram(version.data);

        $("diagramVersionHistoryDialog").close();

        $("diagramVersionPreviewDialog").showModal();
    }

    async function restoreVersion() {
        if (!selectedVersion) return;

        const sourceSrs = srsContent;

        if (!checkSrsApproval()) {
            window.IntelliSEFeedback.showToast("The SRS must be approved first.", "warning");
            return;
        }

        if (
            sourceSrs !== srsContent ||
            selectedVersion.srsContent !== srsContent
        ) {
            window.IntelliSEFeedback.showToast("This version belongs to an outdated SRS.", "warning");

            return;
        }

        if (!canAccessDiagram(currentDiagramIndex)) return;

        if (!await window.IntelliSEFeedback.confirmInline(
            "Restore this version as a new approved version? Existing versions will be preserved.", { acceptText: "Restore" }
        )) {
            return;
        }

        const previousData = diagramData;

        const previousDraft = localStorage.getItem(
            getDiagramKey()
        );

        try {
            diagramData = normalizeDiagramForDisplay(selectedVersion.data);

            if (!saveDiagram()) {
                diagramData = previousData;
                return;
            }

            saveApprovedVersion();

        } catch (error) {
            diagramData = previousData;

            try {
                if (previousDraft === null) {
                    localStorage.removeItem(getDiagramKey());

                } else {
                    localStorage.setItem(
                        getDiagramKey(),
                        previousDraft
                    );
                }

            } catch (storageError) {
                console.error(storageError);
            }

            clearTimeout(saveTimer);

            $("diagramSaveStatus").textContent =
                "Save failed";

            window.IntelliSEFeedback.showToast("Unable to restore the version.", "error");

            console.error(error);
            return;
        }

        $("diagramVersionPreviewDialog").close();

        selectedVersion = null;

        resetSelection();
        showDiagramEditor();
        updateDiagramInterface();

        $("diagramApprovalMessage").textContent =
            "Version restored successfully.";
    }

    /* 22. Approve Diagram */

    function approveDiagram() {
        if (!diagramData || !diagramData.nodes.length) return;

        const sourceSrs = srsContent;

        if (!checkSrsApproval()) {
            loadProjectInformation();
            return;
        }

        if (sourceSrs !== srsContent) {
            openDiagram(currentDiagramIndex);

            window.IntelliSEFeedback.showToast("The SRS has changed. Please regenerate.", "warning");

            return;
        }

        if (!canAccessDiagram(currentDiagramIndex)) return;

        if (isApproved()) {
            continueToNextDiagram();
            return;
        }

        confirmApproval();
    }

    function confirmApproval() {
        const sourceSrs = srsContent;

        if (!checkSrsApproval()) {
            loadProjectInformation();

            window.IntelliSEFeedback.showToast("The SRS has changed. Please regenerate.", "warning");

            return;
        }

        if (sourceSrs !== srsContent) {
            openDiagram(currentDiagramIndex);

            window.IntelliSEFeedback.showToast("The SRS has changed. Please regenerate.", "warning");

            return;
        }

        if (!canAccessDiagram(currentDiagramIndex)) return;

        if (!diagramData || !diagramData.nodes.length) return;

        if (isApproved()) {
            continueToNextDiagram();
            return;
        }

        /* Warnings do not block approval */

        validateDiagramConsistency();

        if (!saveDiagram()) {
            window.IntelliSEFeedback.showToast("Unable to save the diagram.", "error");
            return;
        }

        try {
            saveApprovedVersion();

            resetSelection();
            showDiagramEditor();
            updateDiagramInterface();

            continueToNextDiagram();

        } catch (error) {
            $("diagramApprovalMessage").textContent =
                "Unable to approve the diagram.";

            console.error(error);
        }
    }

    function continueToNextDiagram() {
    if (!isApproved()) {
        return;
    }

    if (currentDiagramIndex < diagramTypes.length - 1) {
        openDiagram(currentDiagramIndex + 1);

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

        return;
    }

    if (allDiagramsApproved()) {
        window.location.href = window.IntelliSERoutes.methodology;
    }
}
    /* 23. Initialize Events */

    function initializeEvents() {
        $("generateDiagramButton")
            .addEventListener("click", generateDiagram);

        $("retryDiagramButton")
            .addEventListener("click", generateDiagram);

        $("addElementButton")
            .addEventListener("click", addElement);

        $("addRelationshipButton")
            .addEventListener("click", addRelationship);

        $("editElementButton")
            .addEventListener("click", editSelectedElement);

        $("deleteElementButton")
            .addEventListener("click", deleteSelectedElement);

        $("approveDiagramButton")
            .addEventListener("click", approveDiagram);

        $("exportDiagramPngButton")
            .addEventListener("click", () => exportDiagram("png"));

        $("exportDiagramPdfButton")
            .addEventListener("click", () => exportDiagram("pdf"));

        $("diagramVersionHistoryButton")
            .addEventListener("click", openVersionHistory);

        $("closeDiagramHistoryButton")
            .addEventListener("click", () => {
                $("diagramVersionHistoryDialog").close();
            });

        $("closeDiagramPreviewButton")
            .addEventListener("click", () => {
                $("diagramVersionPreviewDialog").close();
                selectedVersion = null;
                openVersionHistory();
            });

        $("restoreDiagramVersionButton")
            .addEventListener("click", restoreVersion);

        $("regenerateDiagramButton")
            .addEventListener("click", () => {
                $("diagramRegenerateDialog").showModal();
            });

        $("cancelDiagramRegenerationButton")
            .addEventListener("click", () => {
                $("diagramRegenerateDialog").close();
            });

        $("confirmDiagramRegenerationButton")
            .addEventListener("click", () => {
                $("diagramRegenerateDialog").close();
                generateDiagram();
            });

        document.querySelectorAll(".diagram-step")
            .forEach((step, index) => {
                step.addEventListener("click", () => {
                    openDiagram(index);
                });
            });
    }

    /* 24. Initialize Page */
    /* 24. Initialize Page */

    try {
        await syncApprovedSrs();
    } catch (error) {
        $("diagramGenerationSection").hidden = true;
        $("diagramLoading").hidden = true;
        $("diagramErrorMessage").textContent = error.message || "Unable to load the approved SRS for diagram generation.";
        $("diagramError").hidden = false;
        return;
    }

    if (loadProjectInformation()) {
        initializeEvents();

        diagramTypes.forEach((_, index) => {
            getVersionHistory(index);
        });

        const firstUnapproved = diagramTypes.findIndex(
            (_, index) => !isApproved(index)
        );

        currentDiagramIndex = firstUnapproved === -1
            ? diagramTypes.length - 1
            : firstUnapproved;

        openDiagram(currentDiagramIndex);
    }

    })();
});
