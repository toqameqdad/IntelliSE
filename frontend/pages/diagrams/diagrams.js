window.IntelliSEProjectContextReady.then(async project => {
    const requestedFixtureType = new URLSearchParams(window.location.search).get("diagram-fixture");
    if (!project && !requestedFixtureType) {
        const description = document.getElementById("diagramProjectDescription");
        if (description) description.textContent = "Project information could not be loaded. Return to My Projects and open an accessible project.";
        const loading = document.getElementById("diagramLoading");
        if (loading) loading.hidden = true;
        const error = document.getElementById("diagramError");
        const errorMessage = document.getElementById("diagramErrorMessage");
        if (errorMessage) errorMessage.textContent = window.IntelliSEProjectContextError?.message || "The selected project could not be verified.";
        if (error) error.hidden = false;
        return;
    }
    (async function () {
    const $ = id => document.getElementById(id);
    const ns = "http://www.w3.org/2000/svg";
    const api = window.IntelliSEApi;
    const layout = window.IntelliSEDiagramLayout;
    const diagramZoomControls = window.IntelliSEDiagramZoom;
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
    let diagramZoom = 1;
    let diagramViewMode = "auto";
    let zoomControls = null;
    let resetCanvasOnRender = true;
    let resizeFrame = null;
    let isDiagramFixture = false;
    let isDiagramFixtureEditable = false;

    /* 2. Project Storage */

    const selectedProject = project;
    const projectId = selectedProject ? String(selectedProject.id) : null;

    // Render the API-verified project context before loading workflow
    // prerequisites. A missing approval baseline should show a gating message
    // with the correct project details instead of leaving the page in its
    // initial loading state.
    if (selectedProject) {
        const projectName = $("diagramProjectName");
        const projectDescription = $("diagramProjectDescription");
        if (projectName) projectName.textContent = selectedProject.projectName || selectedProject.name || "Untitled Project";
        if (projectDescription) projectDescription.textContent = selectedProject.projectDescription || selectedProject.description || "No description available.";
    }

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
        if (isDiagramFixture) return false;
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
        const continueArea = $("diagramContinueArea");
        const continueLink = $("continueToMethodology");
        const diagramsApproved = allDiagramsApproved();
        continueArea.hidden = !diagramsApproved || !projectId;
        if (projectId) continueLink.href = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.methodology, projectId);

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
        const type = diagramTypes[index]?.type;
        if (type === "context") {
            normalized.edges = groupContextEdges(normalized.edges);
            return layout.layoutContext(normalized);
        }
        if (type === "useCase") return layout.layoutUseCase(normalized);
        if (type === "activity") return layout.layoutActivity(normalized);
        if (type === "object") return layout.layoutObject(normalized);
        return normalized;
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
            const useCaseSpacing = 96;
            const useCaseStart = Math.max(100, 55 + Math.max(0, (380 - (cases.length - 1) * useCaseSpacing)) / 2);
            nodes.push(...cases.map((item, index) => ({ id: item.id, label: item.name, type: "useCase", x: 400, y: Math.round(useCaseStart + index * useCaseSpacing) })));
            const edges = cases.flatMap(item => (item.actorIds || []).map((actorId, index) => ({ id: `association-${item.id}-${actorId}-${index}`, source: actorId, target: item.id, label: "" })));
            edges.push(...(result.relationships || []).map((relationship, index) => ({ id: `relationship-${index + 1}`, source: relationship.source, target: relationship.target, label: relationship.relationshipType })));
            return layout.layoutUseCase({ nodes, edges, systemName: result.system?.name || projectName || "University Management System" });
        }
        if (type === "activity") {
            const sourceNodes = result.nodes || [];
            const nodes = sourceNodes.map((item, index) => ({
                id: item.id,
                label: item.partition ? `${item.name} (${item.partition})` : item.name,
                type: ({ initial: "start", action: "activity", decision: "decision", merge: "activity", fork: "fork", join: "join", activity_final: "end" })[item.nodeType] || "activity",
                x: 400,
                y: Math.round(55 + index * 112)
            }));
            return { nodes, edges: (result.flows || []).map((flow, index) => ({ id: `flow-${index + 1}`, source: flow.source, target: flow.target, label: flow.condition || "" })) };
        }
        const objects = result.objects || [];
        const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(objects.length))));
        const nodes = objects.map((item, index) => ({
            id: item.id,
            label: `${item.name} : ${item.className}`,
            attributes: Array.isArray(item.attributes) ? item.attributes : [],
            type: "object",
            x: 180 + (index % columns) * 250,
            y: 120 + Math.floor(index / columns) * 150
        }));
        return { nodes, edges: (result.links || []).map((link, index) => ({ id: `link-${index + 1}`, source: link.source, target: link.target, label: link.label })) };
    }

    async function requestDiagram() {
        const type = diagramTypes[currentDiagramIndex].type;
        const generated = await api.request(`/api/projects/${encodeURIComponent(projectId)}/diagrams/${encodeURIComponent(type)}/generate`, { method: "POST", body: "{}" });
        return { ...toCanvasDiagram(type, generated.result, selectedProject.projectName || selectedProject.name || "Project"), srsVersionNumber: generated.srsVersionNumber };
    }

    function createDiagramFixture(type) {
        return window.IntelliSEDiagramFixtures.create(type);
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
                const actorDimensions = layout.useCaseDimensions(node);
                return { w: actorDimensions.width, h: actorDimensions.height };

            case "useCase":
                const dimensions = layout.useCaseDimensions(node);
                return { w: dimensions.width, h: dimensions.height };

            case "decision":
            case "activity":
            case "start":
            case "end":
            case "fork":
            case "join": {
                const dimensions = layout.activityNodeDimensions(node);
                return { w: dimensions.width, h: dimensions.height };
            }

            case "object":
                const objectSize = layout.objectDimensions(node);
                return { w: objectSize.width, h: objectSize.height };

            default:
                return { w: 300, h: 104 };
        }
    }

    function boundary(node, other) {
        // Actor hit geometry follows the visible UML stick figure. The larger
        // layout box reserves room for its caption and should not be used as
        // the association endpoint.
        if (node.type === "actor") {
            const centerY = node.y - 5;
            const width = 50;
            const height = 86;
            const dx = other.x - node.x;
            const dy = other.y - centerY;
            const scale = Math.min(
                width / 2 / (Math.abs(dx) || Infinity),
                height / 2 / (Math.abs(dy) || Infinity)
            );
            return { x: node.x + dx * scale, y: centerY + dy * scale };
        }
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

    function getDiagramBounds(data) {
        if (!data.nodes.length) return { x: 0, y: 0, width: 800, height: 520 };
        const boxes = data.nodes.map(node => {
            const { w, h } = getNodeSize(node);
            return { left: node.x - w / 2, right: node.x + w / 2, top: node.y - h / 2, bottom: node.y + h / 2 };
        });
        for (const edge of data.edges || []) {
            const source = data.nodes.find(node => node.id === edge.source);
            const target = data.nodes.find(node => node.id === edge.target);
            if (!source || !target) continue;
            const route = edge.layoutRoute || orthogonalRoute(edge, source, target, data.edges);
            for (const point of route.points || []) boxes.push({ left: point.x - 12, right: point.x + 12, top: point.y - 12, bottom: point.y + 12 });
            if (String(edge.label || "").trim()) {
                const lines = layout.wrapLabel(String(edge.label || ""), edge.layoutBranchDirection ? 12 : 26);
                const objectLinkLabel = diagramTypes[currentDiagramIndex]?.type === "object";
                const point = edge.layoutLabel || route.labelPoint;
                const width = objectLinkLabel
                    ? Math.max(58, Math.max(...lines.map(line => line.length), 1) * 8 + 16)
                    : Math.min(340, Math.max(166, ...lines.map(line => line.length * 9.2 + 34)));
                const height = objectLinkLabel ? 26 : Math.max(40, lines.length * 25 + 18);
                boxes.push({
                    left: point.x - width / 2,
                    right: point.x + width / 2,
                    top: point.y - height / 2,
                    bottom: point.y + height / 2
                });
            }
        }
        const pad = 56;
        const left = Math.min(...boxes.map(box => box.left)) - pad;
        const right = Math.max(...boxes.map(box => box.right)) + pad;
        const top = Math.min(...boxes.map(box => box.top)) - pad;
        const bottom = Math.max(...boxes.map(box => box.bottom)) + pad;
        return { x: left, y: top, width: Math.max(520, right - left), height: Math.max(360, bottom - top) };
    }

    function orthogonalRoute(edge, source, target, edges = []) {
        const start = boundary(source, target);
        const end = boundary(target, source);
        const association = layout.useCaseAssociationRoute(source, target);
        if (association) return association;
        const umlDependency = [source.type, target.type].every(nodeType => nodeType === "useCase") && /include|extend/i.test(String(edge.label || ""));
        if (umlDependency) {
            const dimensions = layout.useCaseDimensions(source);
            const routeX = Math.max(source.x, target.x) + dimensions.width / 2 + 12;
            const sourcePoint = boundary(source, { x: source.x + 1, y: source.y });
            const targetPoint = boundary(target, { x: target.x + 1, y: target.y });
            return {
                points: [sourcePoint, { x: routeX, y: sourcePoint.y }, { x: routeX, y: targetPoint.y }, targetPoint],
                labelPoint: { x: routeX + 65, y: (sourcePoint.y + targetPoint.y) / 2 }
            };
        }
        const horizontal = Math.abs(target.x - source.x) >= Math.abs(target.y - source.y);
        const pair = edges.filter(candidate =>
            (candidate.source === edge.source && candidate.target === edge.target) ||
            (candidate.source === edge.target && candidate.target === edge.source)
        );
        const laneIndex = pair.findIndex(candidate => candidate.id === edge.id);
        const lane = (laneIndex - (pair.length - 1) / 2) * 44;
        if (diagramTypes[currentDiagramIndex]?.type === "object") {
            const aligned = Math.abs(source.x - target.x) < 1 || Math.abs(source.y - target.y) < 1;
            let points;
            if (pair.length === 1 && aligned) {
                points = [start, end];
            } else {
                const horizontalFirst = Math.abs(target.x - source.x) >= Math.abs(target.y - source.y);
                points = horizontalFirst
                    ? [start, { x: end.x + lane, y: start.y }, { x: end.x + lane, y: end.y }, end]
                    : [start, { x: start.x + lane, y: end.y }, { x: end.x, y: end.y }, end];
                points = points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
            }
            let longest = null;
            for (let index = 1; index < points.length; index++) {
                const a = points[index - 1];
                const b = points[index];
                const length = Math.hypot(b.x - a.x, b.y - a.y);
                if (!longest || length > longest.length) longest = { a, b, length };
            }
            return { points, labelPoint: { x: (longest.a.x + longest.b.x) / 2, y: (longest.a.y + longest.b.y) / 2 } };
        }
        const bend = horizontal ? (start.x + end.x) / 2 + lane : (start.y + end.y) / 2 + lane;
        const points = horizontal
            ? [start, { x: bend, y: start.y }, { x: bend, y: end.y }, end]
            : [start, { x: start.x, y: bend }, { x: end.x, y: bend }, end];
        return { points, labelPoint: horizontal ? { x: bend, y: (start.y + end.y) / 2 - 20 } : { x: (start.x + end.x) / 2 + 20, y: bend - 20 } };
    }

    function getDisplayEdgeLabel(edge, type) {
        const value = String(edge.label || "").trim();
        if (type === "useCase" && /include/i.test(value)) return "<<include>>";
        if (type === "useCase" && /extend/i.test(value)) return "<<extend>>";
        return value;
    }

    function positionDiagramLabels(data, type) {
        let edges = data.edges.map(edge => ({ ...edge, layoutLabel: null, layoutLabelBounds: null }));
        const nodes = data.nodes;
        const nodeBoxes = nodes.map(node => {
            const { w, h } = getNodeSize(node);
            return { left: node.x - w / 2 - 10, right: node.x + w / 2 + 10, top: node.y - h / 2 - 10, bottom: node.y + h / 2 + 10 };
        });
        const routes = edges.map(edge => {
            const source = nodes.find(node => node.id === edge.source);
            const target = nodes.find(node => node.id === edge.target);
            return source && target ? orthogonalRoute(edge, source, target, edges) : { points: [], labelPoint: { x: 0, y: 0 } };
        });
        if (type === "activity") {
            const routeMap = new Map(edges.map((edge, index) => [edge.id, routes[index]]));
            edges = layout.positionActivityBranchLabels({ ...data, edges }, routeMap, nodeBoxes).edges;
        }
        const occupied = [];
        edges.forEach((edge, index) => {
            edge.layoutRoute = routes[index];
            const displayLabel = getDisplayEdgeLabel(edge, type);
            if (!displayLabel) return;
            if (edge.layoutLabel) {
                occupied.push(edge.layoutLabelBounds);
                return;
            }
            const umlDependency = type === "useCase" && /include|extend/i.test(String(edge.label || ""));
            const lines = layout.wrapLabel(displayLabel, 24);
            const width = type === "object"
                ? Math.max(58, Math.max(...lines.map(line => line.length), 1) * 8 + 16)
                : umlDependency
                ? Math.max(112, Math.max(...lines.map(line => line.length), 1) * 8.2 + 28)
                : Math.min(340, Math.max(166, Math.max(...lines.map(line => line.length), 1) * 9.2 + 34));
            const height = type === "object" ? 26 : Math.max(40, lines.length * 25 + 18);
            const base = routes[index].labelPoint;
            if (type === "object") {
                edge.layoutLabel = base;
                occupied.push({ left: base.x - width / 2, right: base.x + width / 2, top: base.y - 14, bottom: base.y + 14 });
                return;
            }
            if (umlDependency) {
                edge.layoutLabel = base;
                occupied.push({ left: base.x - width / 2, right: base.x + width / 2, top: base.y - 20, bottom: base.y - 20 + height });
                return;
            }
            const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            let chosen = null;
            for (let ring = 0; ring < Math.max(10, edges.length * 3) && !chosen; ring++) {
                const candidates = ring === 0 ? [[0, 0]] : [];
                if (ring) {
                    for (let step = -ring; step <= ring; step++) candidates.push([step * 92, -ring * 70], [step * 92, ring * 70]);
                    for (let step = -ring + 1; step < ring; step++) candidates.push([-ring * 92, step * 70], [ring * 92, step * 70]);
                }
                for (const [offsetX, offsetY] of candidates) {
                    const center = { x: base.x + offsetX, y: base.y + offsetY };
                    const box = { left: center.x - width / 2, right: center.x + width / 2, top: center.y - 20, bottom: center.y - 20 + height };
                    const collidesRoute = routes.some(route => layout.routeIntersectsBox(route.points, box, 13));
                    if (!nodeBoxes.some(other => intersects(box, other)) && !occupied.some(other => intersects(box, other)) && !collidesRoute) {
                        chosen = center;
                        occupied.push(box);
                        break;
                    }
                }
            }
            edge.layoutLabel = chosen || base;
        });
        return { ...data, edges };
    }

    function nearestRoutePoint(points, point) {
        let best = points[0];
        let bestDistance = Infinity;
        for (let index = 1; index < points.length; index++) {
            const start = points[index - 1];
            const end = points[index];
            const candidate = start.x === end.x
                ? { x: start.x, y: Math.max(Math.min(start.y, end.y), Math.min(Math.max(start.y, end.y), point.y)) }
                : { x: Math.max(Math.min(start.x, end.x), Math.min(Math.max(start.x, end.x), point.x)), y: start.y };
            const distance = (candidate.x - point.x) ** 2 + (candidate.y - point.y) ** 2;
            if (distance < bestDistance) { bestDistance = distance; best = candidate; }
        }
        return best;
    }

    /* 10. Render Diagram */

    function renderDiagram(
        data,
        canvas = $("diagramCanvas"),
        readOnly = isApproved()
    ) {
        const oldSvg = canvas.querySelector("svg");
        const focusedNodeId = document.activeElement?.dataset?.nodeId || null;
        const oldWidth = oldSvg ? Number(oldSvg.getAttribute("width")) : 0;
        const oldHeight = oldSvg ? Number(oldSvg.getAttribute("height")) : 0;
        const oldStyle = getComputedStyle(canvas);
        const oldPaddingLeft = parseFloat(oldStyle.paddingLeft) || 0;
        const oldPaddingRight = parseFloat(oldStyle.paddingRight) || 0;
        const oldPaddingTop = parseFloat(oldStyle.paddingTop) || 0;
        const oldPaddingBottom = parseFloat(oldStyle.paddingBottom) || 0;
        const oldContentWidth = Math.max(1, canvas.clientWidth - oldPaddingLeft - oldPaddingRight);
        const oldContentHeight = Math.max(1, canvas.clientHeight - oldPaddingTop - oldPaddingBottom);
        const oldLeft = oldPaddingLeft + Math.max(0, (oldContentWidth - oldWidth) / 2);
        const oldTop = oldPaddingTop + Math.max(0, (oldContentHeight - oldHeight) / 2);
        const scrollCenterX = oldWidth ? (canvas.scrollLeft + oldContentWidth / 2 - oldLeft) / oldWidth : 0.5;
        const scrollCenterY = oldHeight ? (canvas.scrollTop + oldContentHeight / 2 - oldTop) / oldHeight : 0.5;
        canvas.replaceChildren();

        const type = diagramTypes[currentDiagramIndex].type;
        const arranged = type === "context" ? data : normalizeDiagramForDisplay(data);
        const displayData = type === "context" ? layout.positionContextLabels(arranged) : positionDiagramLabels(arranged, type);
        canvas.classList.toggle("is-zoomed", diagramZoom > 1.01);
        const bounds = type === "context" ? layout.getBounds(displayData) : type === "useCase" ? layout.getUseCaseBounds(displayData) : getDiagramBounds(displayData);
        const canvasStyle = getComputedStyle(canvas);
        const viewportWidth = Math.max(1, canvas.clientWidth - parseFloat(canvasStyle.paddingLeft) - parseFloat(canvasStyle.paddingRight));
        const viewportHeight = Math.max(1, canvas.clientHeight - parseFloat(canvasStyle.paddingTop) - parseFloat(canvasStyle.paddingBottom));
        if (diagramViewMode === "auto") diagramViewMode = diagramZoomControls.getPreferredViewMode(bounds, viewportWidth, viewportHeight, type);
        if (zoomControls) zoomControls.setMode(diagramViewMode, false);
        canvas.classList.toggle("is-fit-width", diagramViewMode === "width");
        const viewport = diagramZoomControls.getViewportGeometry(bounds, diagramZoom, viewportWidth, viewportHeight, diagramViewMode);
        const svg = svgElement("svg", {
            viewBox: viewport.viewBox,
            width: viewport.width,
            height: viewport.height,
            preserveAspectRatio: "xMidYMid meet"
        });
        svg.setAttribute("data-fit-view-box", `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
        svg.style.width = `${viewport.width}px`;
        svg.style.height = `${viewport.height}px`;
        svg.style.maxWidth = "none";
        svg.style.margin = "auto";
        if (canvas.id === "diagramCanvas") {
            $("diagramZoomLevel").textContent = viewport.percentage;
            $("diagramZoomWidth").setAttribute("aria-pressed", String(diagramViewMode === "width"));
            $("diagramZoomFit").setAttribute("aria-pressed", String(diagramViewMode === "all"));
        }

        svg.style.touchAction = "none";

        const defs = svgElement("defs");

        const markerId = canvas.id === "diagramCanvas"
            ? "diagramArrow"
            : "previewDiagramArrow";

        const marker = svgElement("marker", {
            id: markerId,
            markerWidth: 12,
            markerHeight: 12,
            refX: 10,
            refY: 5,
            orient: "auto"
        });

        marker.appendChild(svgElement("path", {
            d: "M0 0 L10 5 L0 10 Z",
            fill: "#9068bd"
        }));

        defs.appendChild(marker);
        const openMarker = svgElement("marker", {
            id: `${markerId}Open`, markerWidth: 12, markerHeight: 12,
            refX: 10, refY: 5, orient: "auto", markerUnits: "strokeWidth"
        });
        openMarker.appendChild(svgElement("path", { d: "M1 1 L10 5 L1 9", fill: "none", stroke: "#6f4a99", "stroke-width": 1.8 }));
        defs.appendChild(openMarker);
        svg.appendChild(defs);

        /* Use Case System Boundary */

        if (type === "useCase") {
            const boundary = displayData.systemBoundary;
            svg.appendChild(svgElement("rect", {
                x: boundary.x, y: boundary.y, width: boundary.width, height: boundary.height,
                rx: 18, fill: "#fcfaff", stroke: "#7650a2", "stroke-width": 3
            }));
            const title = svgElement("text", { x: boundary.x + 28, y: boundary.y + 44, "font-size": 25, "font-weight": 700, fill: "#43245f" });
            title.textContent = displayData.systemName || "University Management System";
            svg.appendChild(title);
        }

        /* Relationships */

        const labelEntries = [];
        displayData.edges.forEach(edge => {
            const source = displayData.nodes.find(
                node => node.id === edge.source
            );

            const target = displayData.nodes.find(
                node => node.id === edge.target
            );

            if (!source || !target) return;

            const route = type === "context" ? layout.contextRoute(edge, source, target, displayData.edges, displayData) : edge.layoutRoute;
            const start = route.points[0];
            const end = route.points.at(-1);

            const selected =
                !readOnly &&
                selectedElement?.kind === "edge" &&
                selectedElement.id === edge.id;

            const group = svgElement("g");
            group.dataset.edgeId = edge.id;

            group.style.cursor = readOnly
                ? "default"
                : "pointer";

            const pathData = `M ${route.points.map(point => `${point.x} ${point.y}`).join(" L ")}`;
            const line = svgElement("path", { d: pathData, fill: "none" });
            line.setAttribute("stroke", selected ? "#4e267b" : "#6f4a99");
            line.setAttribute("stroke-width", selected ? 4.2 : 3);
            line.setAttribute("stroke-linejoin", "round");
            const umlDependency = type === "useCase" && /include|extend/i.test(String(edge.label || ""));
            const directed = type === "context" || type === "activity" || umlDependency;
            if (directed) line.setAttribute("marker-end", `url(#${umlDependency ? `${markerId}Open` : markerId})`);
            if (umlDependency) line.setAttribute("stroke-dasharray", "7 5");

            const hit = svgElement("path", { d: pathData, fill: "none", stroke: "transparent", "stroke-width": 18 });
            const labelPoint = edge.layoutLabel || route.labelPoint || {
                x: (start.x + end.x) / 2 - ((end.y - start.y) / (Math.hypot(end.x - start.x, end.y - start.y) || 1)) * 90,
                y: (start.y + end.y) / 2 + ((end.x - start.x) / (Math.hypot(end.x - start.x, end.y - start.y) || 1)) * 90 - 10
            };
            const displayLabel = getDisplayEdgeLabel(edge, type);
            group.append(line, hit);
            if (displayLabel) {
                labelEntries.push({ edge, route, source, target, displayLabel, labelPoint, umlDependency, isBranchLabel: Boolean(edge.layoutBranchDirection) });
                const labelLines = layout.wrapLabel(displayLabel, edge.layoutBranchDirection ? 12 : type === "context" ? 25 : 24);
                const baseLabelPoint = type === "context"
                    ? layout.contextRoute({ ...edge, layoutLabel: null }, source, target, displayData.edges, displayData).labelPoint
                    : route.labelPoint;
                const displacement = baseLabelPoint ? Math.hypot(labelPoint.x - baseLabelPoint.x, labelPoint.y - baseLabelPoint.y) : 0;
                if (displacement > 12 && type !== "object" && !edge.layoutBranchDirection) {
                    const boxHeight = Math.max(40, labelLines.length * 25 + 18);
                    const nearest = nearestRoutePoint(route.points, { x: labelPoint.x, y: labelPoint.y - boxHeight / 2 });
                    group.appendChild(svgElement("path", {
                        d: `M ${labelPoint.x} ${labelPoint.y - 20} L ${nearest.x} ${nearest.y}`,
                        fill: "none", stroke: "#a08bb8", "stroke-width": 1.5, "stroke-dasharray": "4 4", "pointer-events": "none"
                    }));
                }
            }

            if (!readOnly) {
                group.setAttribute("role", "button");
                group.setAttribute("tabindex", "0");
                group.setAttribute("aria-label", `${umlDependency ? "Dependency" : "Relationship"}: ${displayLabel || `${source.label} to ${target.label}`}`);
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
                group.addEventListener("keydown", event => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (relationshipMode) return;
                    selectedElement = { kind: "edge", id: edge.id };
                    renderDiagram(diagramData);
                    updateEditorButtons();
                    svg.querySelector(`[data-edge-id="${CSS.escape(edge.id)}"]`)?.focus({ preventScroll: true });
                });
            }

            svg.appendChild(group);
        });

        /* Diagram Elements */

        displayData.nodes.forEach(node => {
            const group = svgElement("g");
            group.dataset.nodeId = node.id;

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

            } else if (node.type === "fork" || node.type === "join") {
                shape = svgElement("rect", {
                    ...common,
                    x: node.x - w / 2,
                    y: node.y - h / 2,
                    width: w,
                    height: h,
                    rx: 2,
                    fill: selected ? "#4c267d" : "#7650a2"
                });
                group.appendChild(shape);

            } else if (
                node.type === "start" ||
                node.type === "end"
            ) {
                shape = svgElement("circle", {
                    ...common,
                    cx: node.x,
                    cy: node.y,
                    r: 20,
                    fill: node.type === "start"
                        ? "#352747"
                        : "#ffffff"
                });

                group.appendChild(shape);

                if (node.type === "end") {
                    group.appendChild(svgElement("circle", {
                        cx: node.x,
                        cy: node.y,
                        r: 13,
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

            } else if (node.type === "object") {
                const dimensions = layout.objectDimensions(node);
                shape = svgElement("rect", { ...common, x: node.x - w / 2, y: node.y - h / 2, width: w, height: h, rx: 0 });
                group.appendChild(shape);
                const headerTop = node.y - h / 2;
                if (dimensions.hasAttributes) group.appendChild(svgElement("line", { x1: node.x - w / 2, y1: headerTop + dimensions.headerHeight, x2: node.x + w / 2, y2: headerTop + dimensions.headerHeight, stroke, "stroke-width": 1.5 }));
                const nameText = svgElement("text", { x: node.x, y: headerTop + 24, "text-anchor": "middle", "font-size": 17, "font-weight": 650, "text-decoration": "underline", fill: "#352747", "pointer-events": "none" });
                dimensions.nameLines.forEach((line, index) => { const span = svgElement("tspan", { x: node.x, dy: index ? 23 : 0 }); span.textContent = line; nameText.appendChild(span); });
                group.appendChild(nameText);
                const classText = svgElement("text", { x: node.x, y: headerTop + 24 + dimensions.nameLines.length * 23, "text-anchor": "middle", "font-size": 15, "font-weight": 450, fill: "#574b62", "pointer-events": "none" });
                dimensions.classLines.forEach((line, index) => { const span = svgElement("tspan", { x: node.x, dy: index ? 23 : 0 }); span.textContent = line; classText.appendChild(span); });
                group.appendChild(classText);
                dimensions.attributeLines.forEach((attribute, index) => {
                    const attributeText = svgElement("text", { x: node.x - w / 2 + 14, y: headerTop + dimensions.headerHeight + 24 + index * 25, "text-anchor": "start", "font-size": 15, fill: "#352747", "pointer-events": "none" });
                    attributeText.textContent = attribute;
                    group.appendChild(attributeText);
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

            if (!["start", "end", "fork", "join", "object"].includes(node.type)) {
                group.appendChild(shape);

                const wrapped = ["activity", "decision"].includes(node.type)
                    ? layout.activityNodeDimensions(node).lines
                    : type === "useCase" && node.type === "useCase"
                        ? layout.useCaseDimensions(node).lines
                        : ["system", "entity"].includes(node.type)
                            ? layout.nodeDimensions(node).lines
                            : layout.wrapLabel(node.label, 23);
                const lineHeight = ["activity", "decision"].includes(node.type) ? 27 : type === "useCase" && node.type === "useCase" ? 28 : type === "useCase" && node.type === "actor" ? 22 : ["system", "entity"].includes(node.type) ? 24 : 22;
                const startY = node.type === "actor"
                    ? node.y + (type === "useCase" ? 72 : 58) - ((wrapped.length - 1) * lineHeight) / 2
                    : node.y + 5 - ((wrapped.length - 1) * lineHeight) / 2;
                const text = svgElement("text", {
                    x: node.x,
                    y: startY,
                    "text-anchor": "middle",
                    "font-size": ["activity", "decision"].includes(node.type) ? 20 : type === "useCase" ? (node.type === "actor" ? 20 : 19) : ["system", "entity"].includes(node.type) ? 19 : 18,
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
                group.setAttribute("role", "button");
                group.setAttribute("tabindex", "0");
                group.setAttribute("aria-label", `Select ${node.type}: ${node.label || node.id}`);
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
                group.addEventListener("keydown", event => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (relationshipMode) handleRelationshipSelection(node.id);
                    else {
                        selectedElement = { kind: "node", id: node.id };
                        renderDiagram(diagramData);
                        updateEditorButtons();
                    }
                });
            }

            svg.appendChild(group);
        });

        /* Relationship labels sit above connectors and nodes so they remain visible. */
        const labelLayer = svgElement("g", { "data-diagram-label-layer": "true", "pointer-events": "none" });
        labelEntries.forEach(({ displayLabel, labelPoint, umlDependency, isBranchLabel }) => {
            const labelLines = layout.wrapLabel(displayLabel, isBranchLabel ? 12 : type === "context" ? 25 : 24);
            const maxLength = Math.max(...labelLines.map(lineText => lineText.length), 1);
            const objectLinkLabel = type === "object";
            const boxWidth = objectLinkLabel
                ? Math.max(58, maxLength * 8 + 16)
                : umlDependency
                ? Math.max(112, maxLength * 8.2 + 28)
                : isBranchLabel
                    ? Math.max(76, Math.min(180, maxLength * 11 + 28))
                    : Math.min(340, Math.max(166, maxLength * 9.2 + 34));
            const boxHeight = objectLinkLabel ? 26 : isBranchLabel
                ? Math.max(36, labelLines.length * 23 + 12)
                : Math.max(40, labelLines.length * 25 + 18);
            labelLayer.appendChild(svgElement("rect", {
                x: labelPoint.x - boxWidth / 2,
                y: isBranchLabel || objectLinkLabel ? labelPoint.y - boxHeight / 2 : labelPoint.y - 20,
                width: boxWidth,
                height: boxHeight,
                rx: objectLinkLabel ? 3 : 9,
                fill: "#ffffff",
                "fill-opacity": 0.97,
                stroke: objectLinkLabel ? "none" : "#e2d5f0",
                "stroke-width": objectLinkLabel ? 0 : 1.25
            }));
            const label = svgElement("text", {
                x: labelPoint.x,
                y: objectLinkLabel ? labelPoint.y + 5 : isBranchLabel ? labelPoint.y - ((labelLines.length - 1) * 21) / 2 + 6 : labelPoint.y,
                "text-anchor": "middle",
                "font-size": objectLinkLabel ? 15 : umlDependency ? 16 : 18,
                "font-weight": objectLinkLabel ? 550 : 600,
                fill: "#46266d"
            });
            labelLines.forEach((lineText, lineIndex) => {
                const tspan = svgElement("tspan", { x: label.getAttribute("x"), dy: lineIndex === 0 ? 0 : 21 });
                tspan.textContent = lineText;
                label.appendChild(tspan);
            });
            labelLayer.appendChild(label);
        });
        svg.appendChild(labelLayer);

        if (!readOnly) {
            svg.addEventListener("pointerdown", event => {
                if (event.target === svg) {
                    const startX = event.clientX;
                    const startY = event.clientY;
                    const initialScrollLeft = canvas.scrollLeft;
                    const initialScrollTop = canvas.scrollTop;
                    const pointerId = event.pointerId;
                    let moved = false;
                    const pan = moveEvent => {
                        if (moveEvent.pointerId !== pointerId) return;
                        const deltaX = moveEvent.clientX - startX;
                        const deltaY = moveEvent.clientY - startY;
                        if (Math.abs(deltaX) + Math.abs(deltaY) > 3) moved = true;
                        if (moved) {
                            canvas.scrollLeft = initialScrollLeft - deltaX;
                            canvas.scrollTop = initialScrollTop - deltaY;
                        }
                    };
                    const finishPan = upEvent => {
                        if (upEvent.pointerId !== pointerId) return;
                        window.removeEventListener("pointermove", pan);
                        window.removeEventListener("pointerup", finishPan);
                        window.removeEventListener("pointercancel", finishPan);
                    };
                    window.addEventListener("pointermove", pan);
                    window.addEventListener("pointerup", finishPan);
                    window.addEventListener("pointercancel", finishPan);
                    if (moved) return;
                    resetSelection();
                    renderDiagram(diagramData);
                    updateEditorButtons();
                }
            });
        }

        canvas.appendChild(svg);
        if (focusedNodeId) svg.querySelector(`[data-node-id="${CSS.escape(focusedNodeId)}"]`)?.focus({ preventScroll: true });
        if (canvas.id === "diagramCanvas" && resetCanvasOnRender) {
            canvas.scrollLeft = 0;
            canvas.scrollTop = 0;
            resetCanvasOnRender = false;
        } else if (oldSvg) {
            const left = viewportWidth > viewport.width ? (viewportWidth - viewport.width) / 2 : 0;
            const top = viewportHeight > viewport.height ? (viewportHeight - viewport.height) / 2 : 0;
            canvas.scrollLeft = Math.max(0, left + viewport.width * scrollCenterX - viewportWidth / 2);
            canvas.scrollTop = Math.max(0, top + viewport.height * scrollCenterY - viewportHeight / 2);
        }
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
            activity: ["activity", "decision", "fork", "join", "start", "end"],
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

        const editable = Boolean(diagramData && (!isDiagramFixture || isDiagramFixtureEditable) && !isApproved());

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
            isApproved() ? "Approved" : "Approve & Continue";
        if (isApproved() && currentDiagramIndex < diagramTypes.length - 1) {
            $("approveDiagramButton").textContent = "Continue to Next Diagram";
        }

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
        const projectName = String(isDiagramFixture ? "Diagram-Fixture" : selectedProject?.projectName || selectedProject?.name || "Project")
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
        if (isDiagramFixture) {
            $("diagramSaveStatus").textContent = "Fixture changes are temporary";
            return true;
        }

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
        diagramZoom = 1;
        zoomControls?.setZoom(1);
        diagramViewMode = "auto";
        resetCanvasOnRender = true;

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
        $("diagramContinueArea").hidden = false;
        $("continueToMethodology").href = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.methodology, projectId);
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

        zoomControls = diagramZoomControls.bindControls({
            zoomInButton: $("diagramZoomIn"),
            zoomOutButton: $("diagramZoomOut"),
            fitWidthButton: $("diagramZoomWidth"),
            fitAllButton: $("diagramZoomFit"),
            initialZoom: diagramZoom,
            initialMode: diagramViewMode === "width" ? "width" : "all",
            onChange: (zoom, previousZoom, mode, previousMode) => {
                diagramZoom = zoom;
                diagramViewMode = mode;
                if (mode !== previousMode || zoom === 1) resetCanvasOnRender = true;
                if (diagramData) renderDiagram(diagramData);
            }
        });
        diagramZoom = zoomControls.getZoom();
        diagramViewMode = zoomControls.getMode();

        if ("ResizeObserver" in window) {
            const canvasObserver = new ResizeObserver(() => {
                if (!diagramData || resizeFrame !== null) return;
                resizeFrame = window.requestAnimationFrame(() => {
                    resizeFrame = null;
                    renderDiagram(diagramData);
                });
            });
            canvasObserver.observe($("diagramCanvas"));
        }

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

    const fixtureType = requestedFixtureType;
    const fixtureIndex = diagramTypes.findIndex(diagram => diagram.type === fixtureType);
    if (fixtureIndex >= 0) {
        isDiagramFixture = true;
        isDiagramFixtureEditable = new URLSearchParams(window.location.search).get("editable") === "1";
        currentDiagramIndex = fixtureIndex;
        diagramZoom = 1;
        diagramData = createDiagramFixture(fixtureType);
        const title = diagramTypes[fixtureIndex].title;
        $("diagramTitle").textContent = `${title} Fixture`;
        $("diagramEditorTitle").textContent = `${title} Fixture`;
        $("diagramDescription").textContent = "Isolated in-memory fixture. Saved diagrams and approval status remain untouched.";
        $("diagramProgressText").textContent = "Fixture preview";
        $("diagramProgressText").closest(".diagram-progress-header").parentElement.hidden = true;
        $("diagramGenerationSection").hidden = true;
        $("diagramLockedSection").hidden = true;
        $("diagramProjectInformation").hidden = true;
        $("diagramEditorSection").hidden = false;
        $("diagramStatus").textContent = "Test Fixture";
        $("diagramVersionNumber").textContent = isDiagramFixtureEditable ? "Temporary editable fixture" : "Read-only preview";
        $("diagramVersionHistoryButton").hidden = true;
        $("regenerateDiagramButton").hidden = true;
        $("approveDiagramButton").hidden = true;
        $("diagramApprovalMessage").textContent = "This preview uses in-memory fixture data only.";
        $("diagramEditorMode").textContent = isDiagramFixtureEditable ? "Temporary fixture" : "Read-only fixture";
        $("diagramSaveStatus").textContent = "Fixture data is not saved";
        $("diagramEditorFooterMessage").textContent = "Saved project data and approval states are untouched.";
        renderDiagram(diagramData, $("diagramCanvas"), !isDiagramFixtureEditable);
        initializeEvents();
        updateEditorButtons();
        return;
    }

    try {
        await syncApprovedSrs();
    } catch (error) {
        $("diagramGenerationSection").hidden = true;
        $("diagramLoading").hidden = true;
        $("diagramErrorMessage").textContent = error.message || "Unable to load the approved SRS for diagram generation.";
        $("diagramError").hidden = false;
        return;
    }

    try {
        const architecture = await api.request(`/api/projects/${encodeURIComponent(projectId)}/architecture`);
        const legacyApprovedDiagram = diagramTypes.some((_, index) => Boolean(getStoredData(getApprovalKey(index), null)));
        if (!architecture.isApproved && !legacyApprovedDiagram) {
            $("diagramGenerationSection").hidden = true;
            $("diagramEditorSection").hidden = true;
            $("diagramLockedSection").hidden = false;
            const heading = $("diagramLockedSection").querySelector("h2");
            const paragraph = $("diagramLockedSection").querySelector("p");
            if (heading) heading.textContent = "Architecture Approval Required";
            if (paragraph) paragraph.textContent = "Approve Architecture Design before starting System Diagrams.";
            const link = $("diagramLockedSection").querySelector("a");
            if (link) { link.href = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.architecture, projectId); link.textContent = "Review Architecture Design"; }
            return;
        }
    } catch (error) {
        $("diagramGenerationSection").hidden = true;
        $("diagramLockedSection").hidden = false;
        const paragraph = $("diagramLockedSection").querySelector("p");
        if (paragraph) paragraph.textContent = error.message || "Could not verify approved architecture.";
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
