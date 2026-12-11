(function () {
    const $ = id => document.getElementById(id);
    const ns = "http://www.w3.org/2000/svg";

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
            window.location.href = "./login.html";
            return false;
        }

        if (!selectedProject) {
            window.location.href = "./dashboard.html";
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

    /* 7. Mock Diagram Generation */

    async function requestDiagram() {
        await new Promise(resolve =>
            setTimeout(resolve, 1000)
        );

        const type = diagramTypes[currentDiagramIndex].type;

        const node = (id, label, type, x, y) => ({
            id, label, type, x, y
        });

        const edge = (id, source, target, label = "") => ({
            id, source, target, label
        });

        if (type === "context") {
            return {
                nodes: [
                    node("system", selectedProject.projectName,
                        "system", 400, 220),

                    node("customer", "Customer",
                        "entity", 100, 100),

                    node("admin", "Administrator",
                        "entity", 700, 100),

                    node("payment", "Payment Gateway",
                        "entity", 400, 410)
                ],

                edges: [
                    edge("e1", "customer", "system",
                        "Order Details"),

                    edge("e2", "admin", "system",
                        "Management Data"),

                    edge("e3", "system", "payment",
                        "Payment Request")
                ]
            };
        }

        if (type === "useCase") {
            return {
                nodes: [
                    node("customer", "Customer",
                        "actor", 100, 220),

                    node("admin", "Administrator",
                        "actor", 700, 220),

                    node("browse", "Browse Products",
                        "useCase", 400, 70),

                    node("order", "Place Order",
                        "useCase", 400, 180),

                    node("pay", "Make Payment",
                        "useCase", 400, 290),

                    node("manage", "Manage Products",
                        "useCase", 400, 400)
                ],

                edges: [
                    edge("e1", "customer", "browse"),
                    edge("e2", "customer", "order"),
                    edge("e3", "customer", "pay"),
                    edge("e4", "admin", "manage")
                ]
            };
        }

        if (type === "activity") {
            return {
                nodes: [
                    node("start", "Start",
                        "start", 400, 30),

                    node("browse", "Browse Products",
                        "activity", 400, 110),

                    node("cart", "Add to Cart",
                        "activity", 400, 200),

                    node("decision", "Payment Valid?",
                        "decision", 400, 290),

                    node("success", "Confirm Order",
                        "activity", 400, 390),

                    node("failed", "Retry Payment",
                        "activity", 680, 290),

                    node("end", "End",
                        "end", 400, 455)
                ],

                edges: [
                    edge("e1", "start", "browse"),
                    edge("e2", "browse", "cart"),
                    edge("e3", "cart", "decision"),
                    edge("e4", "decision", "success", "Yes"),
                    edge("e5", "decision", "failed", "No"),
                    edge("e6", "success", "end"),
                    edge("e7", "failed", "decision")
                ]
            };
        }

        return {
            nodes: [
                node("customer", "customer1 : Customer",
                    "object", 130, 100),

                node("order", "order1 : Order",
                    "object", 400, 100),

                node("product", "product1 : Product",
                    "object", 670, 100),

                node("payment", "payment1 : Payment",
                    "object", 400, 340)
            ],

            edges: [
                edge("e1", "customer", "order", "places"),
                edge("e2", "order", "product", "contains"),
                edge("e3", "order", "payment", "paid by")
            ]
        };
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

            if (!checkSrsApproval() ||
                sourceSrs !== srsContent) {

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

        const svg = svgElement("svg", {
            viewBox: "0 0 800 480",
            width: "100%",
            height: "480"
        });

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

        const type = diagramTypes[currentDiagramIndex].type;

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

        data.edges.forEach(edge => {
            const source = data.nodes.find(
                node => node.id === edge.source
            );

            const target = data.nodes.find(
                node => node.id === edge.target
            );

            if (!source || !target) return;

            const start = boundary(source, target);
            const end = boundary(target, source);

            const selected =
                !readOnly &&
                selectedElement?.kind === "edge" &&
                selectedElement.id === edge.id;

            const group = svgElement("g");

            group.style.cursor = readOnly
                ? "default"
                : "pointer";

            const attributes = {
                x1: start.x,
                y1: start.y,
                x2: end.x,
                y2: end.y
            };

            const line = svgElement("line", {
                ...attributes,
                stroke: selected ? "#58338c" : "#9068bd",
                "stroke-width": selected ? 4 : 2
            });

            if (type === "context" || type === "activity") {
                line.setAttribute(
                    "marker-end", `url(#${markerId})`
                );
            }

            const hit = svgElement("line", {
                ...attributes,
                stroke: "transparent",
                "stroke-width": 18
            });

            const label = svgElement("text", {
                x: (start.x + end.x) / 2,
                y: (start.y + end.y) / 2 - 10,
                "text-anchor": "middle",
                "font-size": 13,
                fill: "#58338c",
                stroke: "#ffffff",
                "stroke-width": 4,
                "paint-order": "stroke"
            });

            label.textContent = edge.label || "";

            group.append(line, hit, label);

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

        data.nodes.forEach(node => {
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

                const text = svgElement("text", {
                    x: node.x,
                    y: node.type === "actor"
                        ? node.y + 55
                        : node.y + 5,
                    "text-anchor": "middle",
                    "font-size": 13,
                    "font-weight": 500,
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

                text.textContent = node.label;

                if (node.label.length > 23) {
                    text.setAttribute("textLength", w - 15);

                    text.setAttribute(
                        "lengthAdjust", "spacingAndGlyphs"
                    );
                }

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
                w / 2,
                Math.min(800 - w / 2, point.x - offsetX)
            );

            node.y = Math.max(
                h / 2,
                Math.min(480 - h / 2, point.y - offsetY)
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

    function addElement() {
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
            const input = prompt(
                `Element type: ${options.join(", ")}`,
                options[0]
            );

            if (input === null) return;

            elementType = options.find(option =>
                option.toLowerCase() === input.trim().toLowerCase()
            );

            if (!elementType) {
                alert("Invalid element type.");
                return;
            }
        }

        const label = prompt("Enter element name:");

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
            alert("Add at least two elements first.");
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

    function handleRelationshipSelection(nodeId) {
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
            alert("Select a different element.");
            return;
        }

        const label = prompt("Enter relationship name:");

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

    function editSelectedElement() {
        if (!selectedElement || isApproved()) return;

        const collection = selectedElement.kind === "node"
            ? diagramData.nodes
            : diagramData.edges;

        const item = collection.find(
            element => element.id === selectedElement.id
        );

        if (!item) return;

        const label = prompt("Edit name:", item.label);

        if (label === null) return;

        if (selectedElement.kind === "node" &&
            !label.trim()) return;

        item.label = label.trim();

        refreshEditor();
    }

    /* 15. Delete Element */

    function deleteSelectedElement() {
        if (!selectedElement || isApproved()) return;

        if (!confirm("Delete the selected item?")) return;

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
        renderDiagram(diagramData);
        updateEditorButtons();
        saveDiagram();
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
            !Array.isArray(saved.data?.nodes) ||
            !Array.isArray(saved.data?.edges)
        ) {
            return false;
        }

        diagramData = saved.data;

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
            `${diagramTypes[currentDiagramIndex].title} - Version ${version.version}`;

        renderDiagram(
            version.data,
            $("diagramVersionPreviewContent"),
            true
        );

        $("restoreDiagramVersionButton").disabled =
            version.srsContent !== srsContent;

        $("diagramVersionHistoryDialog").close();

        $("diagramVersionPreviewDialog").showModal();
    }

    function restoreVersion() {
        if (!selectedVersion) return;

        const sourceSrs = srsContent;

        if (!checkSrsApproval()) {
            alert("The SRS must be approved first.");
            return;
        }

        if (
            sourceSrs !== srsContent ||
            selectedVersion.srsContent !== srsContent
        ) {
            alert(
                "This version belongs to an outdated SRS."
            );

            return;
        }

        if (!canAccessDiagram(currentDiagramIndex)) return;

        if (!confirm(
            "Restore this version as a new approved version?"
        )) {
            return;
        }

        const previousData = diagramData;

        const previousDraft = localStorage.getItem(
            getDiagramKey()
        );

        try {
            diagramData = JSON.parse(
                JSON.stringify(selectedVersion.data)
            );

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

            alert("Unable to restore the version.");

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

            alert(
                "The SRS has changed. Please regenerate."
            );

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

            alert(
                "The SRS has changed. Please regenerate."
            );

            return;
        }

        if (sourceSrs !== srsContent) {
            openDiagram(currentDiagramIndex);

            alert(
                "The SRS has changed. Please regenerate."
            );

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
            alert("Unable to save the diagram.");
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
        window.location.href = "methodology.html";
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