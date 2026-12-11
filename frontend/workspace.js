(function () {
    "use strict";

    const $ = id => document.getElementById(id);

    const storedProject = getStoredData(
        "selectedIntelliSEProject", null
    );

    const selectedProject = storedProject
        ? projects.find(project =>
            String(project.id) === String(storedProject.id)
        )
        : null;

    const projectId = selectedProject?.id;

    const outputs = [
        {
            id: "requirements",
            title: "Requirements",
            approvalKey: `approvedRequirements_${projectId}`,
            historyKey: `requirementVersions_${projectId}`,
            formats: ["pdf", "docx"]
        },
        {
            id: "srs",
            title: "SRS Document",
            approvalKey: `approvedSrs_${projectId}`,
            historyKey: `srsVersions_${projectId}`,
            formats: ["pdf", "docx"]
        },
        ...[
            ["context", "Context Diagram"],
            ["useCase", "Use Case Diagram"],
            ["activity", "Activity Diagram"],
            ["object", "Object Diagram"]
        ].map(([id, title]) => ({
            id,
            title,
            approvalKey: `approvedDiagram_${projectId}_${id}`,
            historyKey: `diagramHistory_${projectId}_${id}`,
            formats: ["pdf", "png"]
        })),
        {
            id: "methodology",
            title: "Development Methodology",
            approvalKey: `approvedMethodology_${projectId}`,
            historyKey: `methodologyHistory_${projectId}`,
            formats: []
        },
        {
            id: "sdlc",
            title: "SDLC Plan",
            approvalKey: `approvedSdlc_${projectId}`,
            historyKey: `sdlcHistory_${projectId}`,
            formats: ["pdf", "docx"]
        }
    ];

    let approvedOutputs = {};
    let currentOutput = "requirements";
    let diagramCounter = 0;

    // 1. Helper Functions

    function setText(id, value) {
        $(id).textContent = value;
    }

    function show(id, visible = true) {
        $(id).hidden = !visible;
    }

    function equal(first, second) {
        return JSON.stringify(first) === JSON.stringify(second);
    }

    function element(tag, className = "", text = "") {
        const node = document.createElement(tag);

        if (className) {
            node.className = className;
        }

        node.textContent = text;

        return node;
    }

    function appendField(container, label, value) {
        const paragraph = element("p");

        paragraph.append(
            element("strong", "", label + ": "),
            document.createTextNode(
                String(value ?? "Not available")
            )
        );

        container.appendChild(paragraph);
    }

    function formatDate(value) {
        if (!value) {
            return "Not recorded";
        }

        const date = new Date(value);

        return Number.isNaN(date.getTime())
            ? "Not recorded"
            : date.toLocaleString("en-US");
    }

    function getOutput(id) {
        return outputs.find(output => output.id === id);
    }

    // 2. Normalize Approved Version History

    function getHistory(output) {
        if (!output) {
            return [];
        }

        const history = getStoredData(
            output.historyKey, []
        );

        if (!Array.isArray(history)) {
            return [];
        }

        return history
            .filter(version =>
                version &&
                typeof version === "object"
            )
            .map(version => {
                let data = version.data;

                if (output.id === "requirements") {
                    data = version.requirements ?? version.data;
                }

                if (output.id === "srs") {
                    data = version.content ?? version.data;
                }

                return {
                    ...version,
                    approvedAt:
                        version.approvedAt ??
                        version.date ??
                        null,
                    data
                };
            })
            .filter(version =>
                Number.isInteger(version.version) &&
                version.version > 0 &&
                version.data != null
            )
            .sort((first, second) =>
                first.version - second.version
            );
    }

    function getCurrentVersion(output) {
        const approval = approvedOutputs[output.id];

        if (!approval) {
            return null;
        }

        const history = getHistory(output);

        if (output.id === "requirements") {
            return [...history].reverse().find(version =>
                equal(version.data, approval)
            ) || null;
        }

        if (output.id === "srs") {
            const matchingVersion = [...history]
                .reverse()
                .find(version =>
                    version.version === approval.version &&
                    version.data === approval.content
                );

            return matchingVersion || {
                version: approval.version,
                approvedAt:
                    approval.approvedAt ??
                    approval.date ??
                    null,
                data: approval.content
            };
        }

        const matchingVersion = [...history]
            .reverse()
            .find(version =>
                version.version === approval.version &&
                equal(version.data, approval.data)
            );

        return matchingVersion || {
            version: approval.version,
            approvedAt:
                approval.approvedAt ??
                approval.date ??
                null,
            data: approval.data
        };
    }

    // 3. Workspace Approval Validation

    function loadApprovedOutputs() {
        approvedOutputs = {};

        for (const output of outputs) {
            const approval = getStoredData(
                output.approvalKey, null
            );

            if (!approval) {
                return false;
            }

            approvedOutputs[output.id] = approval;
        }

        const requirements = getStoredData(
            `requirements_${projectId}`, null
        );

        const approvedRequirements =
            approvedOutputs.requirements;

        if (
            !Array.isArray(requirements) ||
            requirements.length === 0 ||
            !equal(requirements, approvedRequirements)
        ) {
            return false;
        }

        const srsDraft = getStoredData(
            `srsDraft_${projectId}`, null
        );

        const approvedSrs = approvedOutputs.srs;

        if (
            !srsDraft ||
            !approvedSrs.content ||
            srsDraft.content !== approvedSrs.content ||
            approvedSrs.requirements !==
                JSON.stringify(requirements)
        ) {
            return false;
        }

        const diagramTypes = [
            "context",
            "useCase",
            "activity",
            "object"
        ];

        const diagrams = [];

        for (const type of diagramTypes) {
            const draft = getStoredData(
                `diagramDraft_${projectId}_${type}`,
                null
            );

            const approval = approvedOutputs[type];

            if (
                !draft ||
                !approval.data ||
                draft.srsContent !== approvedSrs.content ||
                approval.srsContent !== approvedSrs.content ||
                !equal(draft.data, approval.data)
            ) {
                return false;
            }

            diagrams.push({
                type,
                data: approval.data,
                approvedAt: approval.approvedAt
            });
        }

        const dependencies = {
            requirements,
            approvedRequirements,
            srsContent: approvedSrs.content,
            diagrams
        };

        const methodologyDraft = getStoredData(
            `methodologyDraft_${projectId}`, null
        );

        const methodologyApproval =
            approvedOutputs.methodology;

        if (
            !methodologyDraft ||
            !methodologyApproval.data ||
            !equal(
                methodologyDraft.data,
                methodologyApproval.data
            ) ||
            !equal(
                methodologyDraft.dependencies,
                dependencies
            ) ||
            !equal(
                methodologyApproval.dependencies,
                dependencies
            )
        ) {
            return false;
        }

        const sdlcDraft = getStoredData(
            `sdlcDraft_${projectId}`, null
        );

        const sdlcApproval = approvedOutputs.sdlc;

        if (
            !sdlcDraft ||
            !sdlcApproval.data ||
            !equal(
                sdlcDraft.data,
                sdlcApproval.data
            ) ||
            !equal(
                sdlcDraft.dependencies,
                methodologyApproval
            ) ||
            !equal(
                sdlcApproval.dependencies,
                methodologyApproval
            )
        ) {
            return false;
        }

        return true;
    }

    // 4. Project Information

    function loadProjectInformation() {
        if (!currentUserEmail) {
            window.location.href = "login.html";
            return false;
        }

        if (!selectedProject) {
            window.location.href = "dashboard.html";
            return false;
        }

        setText(
            "workspaceProjectName",
            selectedProject.projectName ||
            selectedProject.name ||
            "Untitled Project"
        );

        setText(
            "workspaceProjectDescription",
            selectedProject.projectDescription ||
            selectedProject.description ||
            "No description available."
        );

        if (!loadApprovedOutputs()) {
            show("workspaceContent", false);
            show("workspaceLockedSection");

            return false;
        }

        setText("workspaceApprovedCount", "8 / 8");
        setText("workspaceProjectStatus", "Completed");

        show("workspaceLockedSection", false);
        show("workspaceContent");

        return true;
    }

    // 5. Requirements Viewer

    function renderRequirements(container, data) {
        const requirements = Array.isArray(data)
            ? data
            : data?.requirements;

        if (!Array.isArray(requirements)) {
            container.appendChild(
                element("p", "", "Requirements unavailable.")
            );
            return;
        }

        const groups = [
            {
                title: "Functional Requirements",
                items: requirements.filter(requirement =>
                    String(requirement.type)
                        .toLowerCase() === "functional"
                )
            },
            {
                title: "Non-Functional Requirements",
                items: requirements.filter(requirement =>
                    [
                        "non-functional",
                        "non_functional",
                        "non functional"
                    ].includes(
                        String(requirement.type).toLowerCase()
                    )
                )
            }
        ];

        groups.forEach(group => {
            const section = element(
                "section", "workspace-content-section"
            );

            section.appendChild(
                element(
                    "h3", "",
                    `${group.title} (${group.items.length})`
                )
            );

            if (!group.items.length) {
                section.appendChild(
                    element("p", "", "No requirements.")
                );
            }

            group.items.forEach((requirement, index) => {
                const card = element(
                    "article", "workspace-requirement-card"
                );

                const heading = element(
                    "div", "workspace-requirement-heading"
                );

                heading.append(
                    element(
                        "h4", "",
                        String(
                            requirement.id ??
                            `Requirement ${index + 1}`
                        )
                    ),
                    element(
                        "span",
                        "workspace-requirement-priority",
                        requirement.priority || "Not specified"
                    )
                );

                card.appendChild(heading);

                appendField(
                    card, "Description",
                    requirement.description
                );

                appendField(
                    card, "Type", requirement.type
                );

                appendField(
                    card, "Source", requirement.source
                );

                appendField(
                    card, "Rationale", requirement.rationale
                );

                section.appendChild(card);
            });

            container.appendChild(section);
        });
    }

    // 6. SRS Viewer

    function renderSrs(container, data) {
        const content = typeof data === "string"
            ? data
            : data?.content;

        container.appendChild(
            element(
                "div",
                "workspace-document",
                content || "SRS content unavailable."
            )
        );
    }

    // 7. Read Only Diagram Viewer

    function svgElement(tag, attributes = {}) {
        const node = document.createElementNS(
            "http://www.w3.org/2000/svg", tag
        );

        Object.entries(attributes).forEach(
            ([key, value]) => {
                node.setAttribute(key, value);
            }
        );

        return node;
    }

    function getNodeSize(node) {
        const sizes = {
            system: [190, 90],
            entity: [145, 65],
            actor: [65, 100],
            useCase: [180, 65],
            action: [170, 55],
            decision: [130, 90],
            start: [35, 35],
            end: [40, 40],
            object: [160, 75]
        };

        return sizes[node.type] || [150, 65];
    }

    function boundary(node, target) {
        const [width, height] = getNodeSize(node);

        const dx = target.x - node.x;
        const dy = target.y - node.y;

        if (!dx && !dy) {
            return {
                x: node.x,
                y: node.y
            };
        }

        let scale;

        if (
            ["useCase", "start", "end"]
                .includes(node.type)
        ) {
            scale = 1 / Math.sqrt(
                (dx / (width / 2)) ** 2 +
                (dy / (height / 2)) ** 2
            );
        } else if (node.type === "decision") {
            scale = 1 / (
                Math.abs(dx) / (width / 2) +
                Math.abs(dy) / (height / 2)
            );
        } else {
            scale = 1 / Math.max(
                Math.abs(dx) / (width / 2),
                Math.abs(dy) / (height / 2)
            );
        }

        return {
            x: node.x + dx * scale,
            y: node.y + dy * scale
        };
    }

    function renderDiagram(container, data, type) {
        if (
            !Array.isArray(data?.nodes) ||
            !Array.isArray(data?.edges)
        ) {
            container.appendChild(
                element("p", "", "Diagram unavailable.")
            );
            return;
        }

        const viewer = element(
            "div", "workspace-diagram-viewer"
        );

        const svg = svgElement("svg", {
            viewBox: "0 0 800 480",
            width: "100%",
            height: 480,
            role: "img",
            "aria-label": getOutput(type).title
        });

        const markerId =
            `workspaceArrow${++diagramCounter}`;

        const defs = svgElement("defs");

        const marker = svgElement("marker", {
            id: markerId,
            markerWidth: 8,
            markerHeight: 8,
            refX: 8,
            refY: 4,
            orient: "auto"
        });

        marker.appendChild(
            svgElement("path", {
                d: "M0 0 L8 4 L0 8 Z",
                fill: "#9068bd"
            })
        );

        defs.appendChild(marker);
        svg.appendChild(defs);

        if (type === "useCase") {
            svg.appendChild(
                svgElement("rect", {
                    x: 230,
                    y: 15,
                    width: 340,
                    height: 455,
                    rx: 8,
                    fill: "#faf7fd",
                    stroke: "#bca2d8",
                    "stroke-dasharray": "5 4"
                })
            );
        }

        // Relationships

        data.edges.forEach(edge => {
            const source = data.nodes.find(
                node => node.id === edge.source
            );

            const target = data.nodes.find(
                node => node.id === edge.target
            );

            if (!source || !target) {
                return;
            }

            const start = boundary(source, target);
            const end = boundary(target, source);

            const line = svgElement("line", {
                x1: start.x,
                y1: start.y,
                x2: end.x,
                y2: end.y,
                stroke: "#9068bd",
                "stroke-width": 2
            });

            if (
                type === "context" ||
                type === "activity"
            ) {
                line.setAttribute(
                    "marker-end",
                    `url(#${markerId})`
                );
            }

            svg.appendChild(line);

            const label = svgElement("text", {
                x: (start.x + end.x) / 2,
                y: (start.y + end.y) / 2 - 10,
                "text-anchor": "middle",
                "font-size": 12,
                fill: "#58338c",
                stroke: "#ffffff",
                "stroke-width": 4,
                "paint-order": "stroke"
            });

            label.textContent = edge.label || "";

            svg.appendChild(label);
        });

        // Diagram Elements

        data.nodes.forEach(node => {
            const group = svgElement("g");

            const [width, height] = getNodeSize(node);

            const common = {
                fill: node.type === "system"
                    ? "#9068bd"
                    : "#f2eafa",
                stroke: "#9068bd",
                "stroke-width": 2
            };

            let shape;

            if (node.type === "useCase") {
                shape = svgElement("ellipse", {
                    ...common,
                    cx: node.x,
                    cy: node.y,
                    rx: width / 2,
                    ry: height / 2
                });

            } else if (node.type === "decision") {
                shape = svgElement("polygon", {
                    ...common,
                    points: [
                        `${node.x},${node.y - height / 2}`,
                        `${node.x + width / 2},${node.y}`,
                        `${node.x},${node.y + height / 2}`,
                        `${node.x - width / 2},${node.y}`
                    ].join(" ")
                });

            } else if (
                node.type === "start" ||
                node.type === "end"
            ) {
                shape = svgElement("circle", {
                    cx: node.x,
                    cy: node.y,
                    r: width / 2,
                    fill: node.type === "start"
                        ? "#9068bd"
                        : "#ffffff",
                    stroke: "#9068bd",
                    "stroke-width": 3
                });

                if (node.type === "end") {
                    group.appendChild(shape);

                    shape = svgElement("circle", {
                        cx: node.x,
                        cy: node.y,
                        r: width / 2 - 6,
                        fill: "#9068bd"
                    });
                }

            } else if (node.type === "actor") {
                group.appendChild(
                    svgElement("circle", {
                        cx: node.x,
                        cy: node.y - 32,
                        r: 12,
                        fill: "#ffffff",
                        stroke: "#9068bd",
                        "stroke-width": 2
                    })
                );

                shape = svgElement("path", {
                    d: [
                        `M ${node.x} ${node.y - 20}`,
                        `L ${node.x} ${node.y + 15}`,
                        `M ${node.x - 22} ${node.y - 5}`,
                        `L ${node.x + 22} ${node.y - 5}`,
                        `M ${node.x} ${node.y + 15}`,
                        `L ${node.x - 20} ${node.y + 40}`,
                        `M ${node.x} ${node.y + 15}`,
                        `L ${node.x + 20} ${node.y + 40}`
                    ].join(" "),
                    fill: "none",
                    stroke: "#9068bd",
                    "stroke-width": 2
                });

            } else {
                shape = svgElement("rect", {
                    ...common,
                    x: node.x - width / 2,
                    y: node.y - height / 2,
                    width,
                    height,
                    rx: node.type === "action" ? 12 : 4
                });
            }

            group.appendChild(shape);

            if (
                node.type !== "start" &&
                node.type !== "end"
            ) {
                const label = svgElement("text", {
                    x: node.x,
                    y: node.type === "actor"
                        ? node.y + 57
                        : node.y + 4,
                    "text-anchor": "middle",
                    "font-size": 12,
                    "font-weight": 600,
                    fill: node.type === "system"
                        ? "#ffffff"
                        : "#352747"
                });

                if (node.type === "object") {
                    label.setAttribute(
                        "text-decoration", "underline"
                    );
                }

                label.textContent = node.label || "";

                group.appendChild(label);
            }

            svg.appendChild(group);
        });

        viewer.appendChild(svg);
        container.appendChild(viewer);
    }

    // 8. Development Methodology Viewer

    function renderMethodology(container, data) {
        if (!data) {
            container.appendChild(
                element("p", "", "Methodology unavailable.")
            );
            return;
        }

        const selected =
            data.selectedMethodology === "Other"
                ? data.customMethodology
                : data.selectedMethodology;

        const selectedCard = element(
            "div", "workspace-methodology-card"
        );

        selectedCard.append(
            element("h3", "", "Selected Methodology"),
            element(
                "div",
                "workspace-methodology-name",
                selected || "Not available"
            )
        );

        container.appendChild(selectedCard);

        const details = element(
            "div", "workspace-content-card"
        );

        details.appendChild(
            element("h3", "", "Recommendation Details")
        );

        appendField(
            details,
            "Recommended Methodology",
            data.recommendedMethodology
        );

        appendField(
            details,
            "Recommendation Rationale",
            data.rationale
        );

        appendField(
            details,
            "Compatibility",
            data.compatibility?.message
        );

        appendField(
            details,
            "Warning Accepted",
            data.warningAccepted ? "Yes" : "No"
        );

        container.appendChild(details);
    }

    // 9. SDLC Plan Viewer

    function appendList(container, title, items) {
        container.appendChild(
            element("h4", "", title)
        );

        const list = element("ul");

        if (Array.isArray(items)) {
            items.forEach(item => {
                list.appendChild(
                    element("li", "", String(item))
                );
            });
        }

        container.appendChild(list);
    }

    function renderTimeline(container, data) {
        const timeline = element(
            "div", "workspace-timeline"
        );

        timeline.appendChild(
            element("h3", "", "Project Timeline")
        );

        const total = data.totalDurationWeeks;

        if (!Number.isFinite(total) || total <= 0) {
            return;
        }

        let elapsed = 0;

        data.phases.forEach(phase => {
            const duration =
                phase.estimatedDurationWeeks;

            const row = element(
                "div", "workspace-timeline-row"
            );

            const track = element(
                "div", "workspace-timeline-track"
            );

            const bar = element(
                "div", "workspace-timeline-bar"
            );

            bar.style.left =
                `${elapsed / total * 100}%`;

            bar.style.width =
                `${duration / total * 100}%`;

            track.appendChild(bar);

            row.append(
                element("span", "", phase.name),
                track,
                element(
                    "span",
                    "workspace-timeline-duration",
                    `Week ${elapsed + 1}–${elapsed + duration}`
                )
            );

            timeline.appendChild(row);

            elapsed += duration;
        });

        container.appendChild(timeline);
    }

    function renderSdlc(container, data) {
        if (!Array.isArray(data?.phases)) {
            container.appendChild(
                element("p", "", "SDLC Plan unavailable.")
            );
            return;
        }

        const summary = element(
            "div", "workspace-sdlc-summary"
        );

        const fields = [
            ["Methodology", data.methodology],
            [
                "Total Duration",
                `${data.totalDurationWeeks} Weeks`
            ],
            ["Phases", data.phases.length]
        ];

        fields.forEach(([label, value]) => {
            const item = element("div");

            item.append(
                element("span", "", label),
                element("strong", "", String(value))
            );

            summary.appendChild(item);
        });

        container.appendChild(summary);

        renderTimeline(container, data);

        data.phases.forEach((phase, index) => {
            const card = element(
                "article", "workspace-phase-card"
            );

            const header = element(
                "div", "workspace-phase-header"
            );

            header.append(
                element(
                    "h3", "",
                    `${index + 1}. ${phase.name}`
                ),
                element(
                    "span",
                    "workspace-phase-duration",
                    `${phase.estimatedDurationWeeks} Weeks`
                )
            );

            card.appendChild(header);

            appendList(
                card, "Objectives", phase.objectives
            );

            appendList(
                card, "Activities", phase.activities
            );

            appendList(
                card, "Deliverables", phase.deliverables
            );

            container.appendChild(card);
        });
    }

    // 10. Output Navigation

    function renderOutput(container, id, record) {
        container.replaceChildren();

        if (!record) {
            container.appendChild(
                element("p", "", "Output unavailable.")
            );
            return;
        }

        const data = record.data ?? record;

        switch (id) {
            case "requirements":
                renderRequirements(container, data);
                break;

            case "srs":
                renderSrs(container, data);
                break;

            case "context":
            case "useCase":
            case "activity":
            case "object":
                renderDiagram(container, data, id);
                break;

            case "methodology":
                renderMethodology(container, data);
                break;

            case "sdlc":
                renderSdlc(container, data);
                break;
        }
    }

    function updateExportButtons(output) {
        show(
            "workspaceExportPdfButton",
            output.formats.includes("pdf")
        );

        show(
            "workspaceExportDocxButton",
            output.formats.includes("docx")
        );

        show(
            "workspaceExportPngButton",
            output.formats.includes("png")
        );

        show(
            "workspaceExportMessage",
            output.formats.length > 0
        );
    }

    function openOutput(id) {
        const output = getOutput(id);
        const approval = approvedOutputs[id];

        if (!output || !approval) {
            return;
        }

        currentOutput = id;

        document.querySelectorAll(
            ".workspace-nav-item"
        ).forEach(button => {
            const active =
                button.dataset.output === id;

            button.classList.toggle("active", active);

            button.setAttribute(
                "aria-pressed", String(active)
            );
        });

        setText(
            "workspaceOutputTitle", output.title
        );

        const currentVersion = getCurrentVersion(output);

        setText(
            "workspaceOutputVersion",
            currentVersion?.version
                ? `Version ${currentVersion.version}`
                : "Not recorded"
        );

        setText(
            "workspaceApprovalDate",
            formatDate(currentVersion?.approvedAt)
        );

        renderOutput(
            $("workspaceOutputContent"),
            id,
            approval
        );

        updateExportButtons(output);
    }

    // 11. Read Only Version History

    function openVersionHistory() {
        const output = getOutput(currentOutput);

        if (!output) {
            return;
        }

        const history = [
            ...getHistory(output)
        ].reverse();

        const container =
            $("workspaceVersionsList");

        container.replaceChildren();

        if (!history.length) {
            container.appendChild(
                element(
                    "p", "",
                    "No approved version history recorded."
                )
            );
        }

        const currentVersion =
            getCurrentVersion(output)?.version;

        history.forEach(version => {
            const item = element(
                "div", "workspace-version-item"
            );

            const isCurrent =
                version.version === currentVersion;

            item.append(
                element(
                    "h3", "",
                    `Version ${version.version}`
                ),
                element(
                    "p", "",
                    "Approved: " +
                    formatDate(version.approvedAt)
                ),
                element(
                    "p",
                    isCurrent
                        ? "workspace-current-version"
                        : "",
                    isCurrent
                        ? "Current Version"
                        : "Previous Version"
                )
            );

            const button = element(
                "button",
                "workspace-secondary-button",
                "View Version"
            );

            button.type = "button";

            button.addEventListener("click", () => {
                previewVersion(output, version);
            });

            item.appendChild(button);
            container.appendChild(item);
        });

        $("workspaceVersionHistoryDialog").showModal();
    }

    function previewVersion(output, version) {
        setText(
            "workspaceVersionPreviewTitle",
            `${output.title} - Version ${version.version}`
        );

        renderOutput(
            $("workspaceVersionPreviewContent"),
            output.id,
            version
        );

        $("workspaceVersionHistoryDialog").close();

        $("workspaceVersionPreviewDialog").showModal();
    }

    // 12. Event Listeners

    function initializeEvents() {
        document.querySelectorAll(
            ".workspace-nav-item"
        ).forEach(button => {
            button.addEventListener("click", () => {
                openOutput(button.dataset.output);
            });
        });

        $("workspaceVersionHistoryButton")
            .addEventListener(
                "click", openVersionHistory
            );

        $("closeWorkspaceHistoryButton")
            .addEventListener("click", () => {
                $("workspaceVersionHistoryDialog")
                    .close();
            });

        $("closeWorkspacePreviewButton")
            .addEventListener("click", () => {
                $("workspaceVersionPreviewDialog")
                    .close();
            });
    }

    // 13. Initialization

    function initialize() {
        try {
            initializeEvents();

            if (!loadProjectInformation()) {
                return;
            }

            openOutput("requirements");

        } catch (error) {
            console.error(error);

            show("workspaceContent", false);
            show("workspaceLockedSection", false);
            show("workspaceErrorSection");

            setText(
                "workspaceErrorMessage",
                "Unable to load the approved project outputs."
            );
        }
    }

    initialize();

})();