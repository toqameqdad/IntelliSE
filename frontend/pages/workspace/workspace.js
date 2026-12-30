let workspaceContextTimeoutId;
let workspaceInitializationStarted = false;
const workspaceContextTimeout = new Promise((_, reject) => {
    workspaceContextTimeoutId = window.setTimeout(() => reject(new Error("Project context request timed out.")), 15000);
});

function showWorkspaceContextError(message) {
    const loading = document.getElementById("workspaceLoadingSection");
    const error = document.getElementById("workspaceErrorSection");
    const detail = document.getElementById("workspaceErrorMessage");
    if (loading) loading.hidden = true;
    if (error) error.hidden = false;
    if (detail) detail.textContent = message;
}

Promise.race([window.IntelliSEProjectContextReady, workspaceContextTimeout]).then(async project => {
    if (!project) {
        const requestedId = new URLSearchParams(window.location.search).get("projectId");
        showWorkspaceContextError(requestedId
            ? "This project is unavailable or you do not have access to it. Check the project link or return to My Projects."
            : "No project was selected. Open a project from My Projects, or use a saved project selection and try again.");
        return;
    }
    if (workspaceInitializationStarted) return;
    workspaceInitializationStarted = true;
    await (async function () {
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
            description: "Approved functional and non-functional requirements for this project.",
            approvalKey: `approvedRequirements_${projectId}`,
            historyKey: `requirementVersions_${projectId}`,
            formats: ["json"]
        },
        {
            id: "srs",
            title: "SRS Document",
            description: "The approved software requirements specification.",
            approvalKey: `approvedSrs_${projectId}`,
            historyKey: `srsVersions_${projectId}`,
            formats: ["pdf", "docx", "json"]
        },
        ...((selectedProject?.workflowState === "ArchitectureApproved" || getStoredData(`approvedArchitecture_${projectId}`, null)) ? [{
            id: "architecture",
            title: "Architecture Design",
            description: "Approved architecture overview, components, technology choices, and trade-offs.",
            approvalKey: `approvedArchitecture_${projectId}`,
            historyKey: `architectureVersions_${projectId}`,
            formats: ["json"]
        }] : []),
        ...[
            ["context", "Context Diagram"],
            ["useCase", "Use Case Diagram"],
            ["activity", "Activity Diagram"],
            ["object", "Object Diagram"]
        ].map(([id, title]) => ({
            id,
            title,
            description: `${title} approved for the current software requirements specification.`,
            approvalKey: `approvedDiagram_${projectId}_${id}`,
            historyKey: `diagramHistory_${projectId}_${id}`,
            formats: ["pdf", "png", "json"]
        })),
        {
            id: "methodology",
            title: "Development Methodology",
            description: "The approved development approach and project methodology details.",
            approvalKey: `approvedMethodology_${projectId}`,
            historyKey: `methodologyHistory_${projectId}`,
            formats: ["json"]
        },
        {
            id: "sdlc",
            title: "SDLC Plan",
            description: "The approved development phases, schedule, activities, and deliverables.",
            approvalKey: `approvedSdlc_${projectId}`,
            historyKey: `sdlcHistory_${projectId}`,
            formats: ["json"]
        }
    ];

    let approvedOutputs = {};
    let currentOutput = "requirements";
    let currentDiagramViewer = null;
    let isExporting = false;
    const apiVersionDetails = new Map();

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

    function setWorkspaceState(state) {
        const states = {
            loading: ["workspaceLoadingSection"],
            empty: ["workspaceEmptySection"],
            error: ["workspaceErrorSection"],
            success: ["workspaceContent"],
            locked: ["workspaceLockedSection"]
        };
        ["workspaceLoadingSection", "workspaceEmptySection", "workspaceErrorSection", "workspaceContent", "workspaceLockedSection"].forEach(id => show(id, false));
        (states[state] || []).forEach(id => show(id));
    }

    async function loadAuthoritativeRequirementsAndSrs(signal) {
        const api = window.IntelliSEApi;
        const prefix = `/api/projects/${encodeURIComponent(projectId)}`;
        const request = endpoint => api.request(endpoint, { signal });
        const requirementVersionRequests = new Map();
        const getRequirementVersion = versionNumber => {
            if (!requirementVersionRequests.has(versionNumber)) {
                const key = `requirements:${versionNumber}`;
                const versionRequest = apiVersionDetails.get(key) || request(`${prefix}/requirements/versions/${encodeURIComponent(versionNumber)}`);
                apiVersionDetails.set(key, versionRequest);
                requirementVersionRequests.set(versionNumber, versionRequest);
            }
            return requirementVersionRequests.get(versionNumber);
        };
        const [requirementsState, srsState] = await Promise.all([
            request(`${prefix}/requirements`),
            request(`${prefix}/srs`)
        ]);
        const architectureState = await request(`${prefix}/architecture`).catch(() => null);
        if (architectureState?.isApproved && architectureState.approvedArchitecture) {
            const approvedArchitecture = architectureState.approvedArchitecture;
            localStorage.setItem(`approvedArchitecture_${projectId}`, JSON.stringify({ data: approvedArchitecture.content, content: approvedArchitecture.content, version: approvedArchitecture.versionNumber, approvedAt: approvedArchitecture.approvedAtUtc, srsVersionNumber: architectureState.srsVersionNumber }));
            const historyKey = `architectureVersions_${projectId}`;
            const history = getStoredData(historyKey, []).filter(version => version.version !== approvedArchitecture.versionNumber);
            history.push({ version: approvedArchitecture.versionNumber, data: approvedArchitecture.content, approvedAt: approvedArchitecture.approvedAtUtc });
            localStorage.setItem(historyKey, JSON.stringify(history));
        } else {
            localStorage.removeItem(`approvedArchitecture_${projectId}`);
        }
        const currentRequirements = Array.isArray(requirementsState?.requirements) ? requirementsState.requirements : [];
        let approvedRequirements = null;
        let requirementsVersion = null;
        if (requirementsState?.latestApprovedVersion) {
            requirementsVersion = await getRequirementVersion(requirementsState.latestApprovedVersion);
            approvedRequirements = Array.isArray(requirementsVersion?.requirements) ? requirementsVersion.requirements : null;
        }
        localStorage.setItem(`requirements_${projectId}`, JSON.stringify(currentRequirements));
        if (approvedRequirements) {
            localStorage.setItem(`approvedRequirements_${projectId}`, JSON.stringify(approvedRequirements));
            const versionsKey = `requirementVersions_${projectId}`;
            const versions = getStoredData(versionsKey, []).filter(version => version.version !== requirementsVersion.versionNumber);
            versions.push({ version: requirementsVersion.versionNumber, approvedAt: requirementsVersion.approvedAtUtc, requirements: approvedRequirements });
            localStorage.setItem(versionsKey, JSON.stringify(versions));
        }

        if (srsState?.isApproved && srsState.latestApprovedVersion) {
            const srsKey = `srs:${srsState.latestApprovedVersion}`;
            if (!apiVersionDetails.has(srsKey)) apiVersionDetails.set(srsKey, request(`${prefix}/srs/versions/${encodeURIComponent(srsState.latestApprovedVersion)}`));
            const approvedSrs = await apiVersionDetails.get(srsKey);
            const srsRequirements = await getRequirementVersion(approvedSrs.requirementsVersionNumber);
            if (approvedSrs?.versionNumber !== srsState.latestApprovedVersion || typeof approvedSrs.content !== "string" || !Array.isArray(srsRequirements?.requirements)) {
                throw new Error("The approved SRS version could not be verified against its approved requirements version.");
            }
            const requirementSnapshot = JSON.stringify(srsRequirements.requirements);
            const previousDraft = getStoredData(`srsDraft_${projectId}`, {});
            localStorage.setItem(`srsDraft_${projectId}`, JSON.stringify({ ...previousDraft, content: srsState.draft?.content || approvedSrs.content, requirements: requirementSnapshot, updatedAt: srsState.draft?.updatedAtUtc || approvedSrs.approvedAtUtc }));
            localStorage.setItem(`approvedSrs_${projectId}`, JSON.stringify({ content: approvedSrs.content, requirements: requirementSnapshot, version: approvedSrs.versionNumber, approvedAt: approvedSrs.approvedAtUtc, requirementsVersion: approvedSrs.requirementsVersionNumber }));
            const historyKey = `srsVersions_${projectId}`;
            const history = getStoredData(historyKey, []).filter(version => version.version !== approvedSrs.versionNumber);
            history.push({ version: approvedSrs.versionNumber, content: approvedSrs.content, approvedAt: approvedSrs.approvedAtUtc, requirementsVersion: approvedSrs.requirementsVersionNumber });
            localStorage.setItem(historyKey, JSON.stringify(history));
        } else {
            localStorage.removeItem(`approvedSrs_${projectId}`);
        }
    }

    function loadProjectInformation() {
        if (!currentUserEmail) {
            window.location.href = window.IntelliSERoutes.login;
            return false;
        }

        if (!selectedProject) {
            window.location.href = window.IntelliSERoutes.dashboard;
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

        const architectureNavigation = document.querySelector?.('[data-output="architecture"]');
        if (architectureNavigation) architectureNavigation.hidden = !getOutput("architecture");

        if (!loadApprovedOutputs()) {
            if (Object.keys(approvedOutputs).length === 0) {
                setWorkspaceState("empty");
                return false;
            }
            const missing = outputs.find(output =>
                !getStoredData(output.approvalKey, null)
            );
            const next = missing || outputs[0];
            const route = {
                requirements: window.IntelliSERoutes.requirements,
                srs: window.IntelliSERoutes.srs,
                architecture: window.IntelliSERoutes.architecture,
                context: window.IntelliSERoutes.diagrams,
                useCase: window.IntelliSERoutes.diagrams,
                activity: window.IntelliSERoutes.diagrams,
                object: window.IntelliSERoutes.diagrams,
                methodology: window.IntelliSERoutes.methodology,
                sdlc: window.IntelliSERoutes.sdlc
            };
            const reason = missing
                ? `Approved output data for ${missing.title} and the stages after it is not available to this workspace yet. Visit that stage to check its current approval state.`
                : "The available approval records do not match the current project dependencies. Review Requirements and the affected workflow stages before releasing outputs.";
            setText("workspaceLockedReason", reason);
            $("workspaceNextStageLink").href = route[next.id]
                ? window.IntelliSERoutes.projectUrl(route[next.id], projectId)
                : window.IntelliSERoutes.dashboard;
            $("workspaceNextStageLink").textContent = missing
                ? `Continue to ${missing.title}`
                : "Review Requirements";
            setWorkspaceState("locked");

            return false;
        }

        const approvedPlan = approvedOutputs.sdlc;
        const planData = approvedPlan?.data;
        const approvedMethodology = approvedOutputs.methodology?.data;
        setText("workspaceMethodology", approvedMethodology?.methodology || planData?.methodology || "—");
        setText("workspaceDuration", Number.isFinite(planData?.totalDurationWeeks)
            ? `${planData.totalDurationWeeks} Weeks`
            : "—");
        setText("workspaceVersion", approvedPlan?.version ? `Version ${approvedPlan.version}` : "—");
        setText("workspaceApprovalDate", approvedPlan?.approvedAt
            ? formatDate(approvedPlan.approvedAt)
            : "—");

        const approvedCount = Object.keys(approvedOutputs).length;
        setText("workspaceApprovedCount", `${approvedCount} of ${outputs.length}`);
        setText("workspaceSidebarCount", `${approvedCount} approved outputs`);
        setText("workspaceApprovalStatus", approvedCount === outputs.length ? "All stages approved" : "Approval required");
        setText("workspaceProjectStatus", approvedCount === outputs.length ? "Completed" : "In progress");
        renderDeliverableCards();

        setWorkspaceState("success");

        return true;
    }

    // 5. Requirements Viewer

    function renderRequirements(container, data) {
        const requirements = Array.isArray(data) ? data : data?.requirements;
        if (!Array.isArray(requirements)) {
            container.appendChild(element("p", "workspace-empty-inline", "Approved requirements are unavailable."));
            return;
        }
        const groups = [
            { title: "Functional Requirements", key: "functional", items: requirements.filter(item => /^functional$/i.test(String(item.type || "").replace(/[ _-]+/g, ""))) },
            { title: "Non-Functional Requirements", key: "nonfunctional", items: requirements.filter(item => /non.?functional/i.test(String(item.type || ""))) }
        ];
        groups.forEach(group => {
            const section = element("section", "workspace-content-section workspace-requirements-group");
            const heading = element("div", "workspace-section-heading");
            heading.append(element("h3", "", group.title), element("span", "workspace-count-badge", `${group.items.length} ${group.items.length === 1 ? "item" : "items"}`));
            section.appendChild(heading);
            if (!group.items.length) section.appendChild(element("p", "workspace-empty-inline", "No approved requirements in this category."));
            group.items.forEach((requirement, index) => {
                const card = element("article", "workspace-requirement-card");
                const heading = element("div", "workspace-requirement-heading");
                const code = requirement.requirementCode || requirement.code || `${group.key === "functional" ? "FR" : "NFR"}-${String(index + 1).padStart(3, "0")}`;
                const identity = element("span", requirement.requirementCode || requirement.code ? "workspace-requirement-code" : "workspace-requirement-code is-presentation-id", code);
                heading.append(identity, element("span", `workspace-requirement-priority is-${String(requirement.priority || "unspecified").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, requirement.priority || "Priority not recorded"));
                card.appendChild(heading);
                card.appendChild(element("p", "workspace-requirement-description", requirement.description || "Description not recorded."));
                const details = element("dl", "workspace-requirement-details");
                [["Type", requirement.type], ["Source", requirement.source], ["Rationale", requirement.rationale]].forEach(([label, value]) => {
                    const item = element("div");
                    item.append(element("dt", "", label), element("dd", "", value || "Not recorded"));
                    details.appendChild(item);
                });
                card.appendChild(details);
                section.appendChild(card);
            });
            container.appendChild(section);
        });
    }

    // 6. SRS Viewer

    function renderSrs(container, record) {
        const content = typeof record === "string" ? record : record?.content;
        if (!content) {
            container.appendChild(element("p", "workspace-empty-inline", "Approved SRS content is unavailable."));
            return;
        }
        const article = element("article", "workspace-document");
        article.setAttribute("aria-label", "Approved SRS document");
        article.innerHTML = window.IntelliSEMarkdown.render(content);
        container.appendChild(article);
        if (/document\s+status:\s*(?:\*\*|__)?\s*draft\b/i.test(content)) {
            container.appendChild(element("p", "workspace-document-metadata-note", `The source document includes its original Draft label. The approved record is Version ${record.version || "not recorded"}.`));
        }
    }

    function renderArchitecture(container, data) {
        const content = typeof data === "string"
            ? data
            : JSON.stringify(data, null, 2);
        const article = element("article", "workspace-document");
        article.setAttribute("aria-label", "Approved Architecture Design document");
        article.innerHTML = window.IntelliSEMarkdown.render(content);
        container.appendChild(article);
    }

    // 7. Read-only diagram viewer uses the same shared layout and zoom utilities as Diagrams.

    function renderDiagram(container, data, type, controls = true) {
        const viewer = window.IntelliSEDiagramViewer.create({
            container, data, type, controls,
            boundaryLabel: selectedProject?.projectName || selectedProject?.name || "System Boundary"
        });
        if (controls) currentDiagramViewer = viewer;
        return viewer;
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

        if (data.recommendedMethodology) appendField(details, "Recommended Methodology", data.recommendedMethodology);
        if (data.rationale) appendField(details, "Recommendation Rationale", data.rationale);
        const compatibility = data.compatibility;
        if (compatibility?.message) {
            const compatibilityCard = element("div", `workspace-compatibility-card is-${compatibility.status || "info"}`);
            compatibilityCard.append(element("strong", "", compatibility.status === "warning" ? "Compatibility warning" : "Compatibility"), element("p", "", compatibility.message));
            if (compatibility.status === "warning") compatibilityCard.append(element("span", "workspace-warning-state", data.warningAccepted ? "Warning acknowledged" : "Warning not acknowledged"));
            details.appendChild(compatibilityCard);
        }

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

        const total = Number(data.totalDurationWeeks) || data.phases.reduce((sum, phase) => sum + (Number(phase.estimatedDurationWeeks) || 0), 0);

        if (!Number.isFinite(total) || total <= 0) {
            return;
        }

        const scale = element("div", "workspace-timeline-scale");
        const markerStep = total <= 16 ? 1 : 5;
        for (let week = 1; week <= total; week += markerStep) scale.appendChild(element("span", "", `W${week}`));
        timeline.appendChild(scale);
        let elapsed = 0;

        data.phases.forEach(phase => {
            const duration = Number(phase.estimatedDurationWeeks) || 0;
            const startWeek = Number(phase.startWeek) || elapsed + 1;
            const endWeek = Number(phase.endWeek) || startWeek + duration - 1;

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
                `${(startWeek - 1) / total * 100}%`;

            bar.style.width =
                `${Math.max(0, endWeek - startWeek + 1) / total * 100}%`;

            track.appendChild(bar);

            row.append(
                element("span", "", phase.name),
                track,
                element(
                    "span",
                    "workspace-timeline-duration",
                    `Week ${startWeek}–${endWeek}`
                )
            );

            timeline.appendChild(row);

            elapsed = Math.max(elapsed + duration, endWeek);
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

        const totalDuration = Number(data.totalDurationWeeks) || data.phases.reduce((sum, phase) => sum + (Number(phase.estimatedDurationWeeks) || 0), 0);
        const summary = element(
            "div", "workspace-sdlc-summary"
        );

        const fields = [
            ["Methodology", data.methodology],
            [
                "Total Duration",
                `${totalDuration} Weeks`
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

            case "architecture":
                renderArchitecture(container, data);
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
        const supported = new Set(output.formats);
        show(
            "workspaceExportPdfButton",
            supported.has("pdf")
        );
        $("workspaceExportPdfButton").disabled = !supported.has("pdf");

        show(
            "workspaceExportDocxButton",
            supported.has("docx")
        );
        $("workspaceExportDocxButton").disabled = !supported.has("docx");

        show(
            "workspaceExportPngButton",
            supported.has("png")
        );
        $("workspaceExportPngButton").disabled = !supported.has("png");

        const message = $("workspaceExportMessage");
        message.textContent = output.formats.length
            ? `Available formats for this output: ${output.formats.map(format => format.toUpperCase()).join(", ")}.`
            : "No download formats are available for this output.";
        message.hidden = false;
    }

    function safeFilename(value) {
        return String(value || "Project")
            .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
            .replace(/[. ]+$/g, "") || "Project";
    }

    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function downloadOutput(id, format, button = null) {
        const output = getOutput(id);
        const approval = approvedOutputs[id];
        if (!output || !approval || !output.formats.includes(format) || isExporting) return;

        isExporting = true;
        if (button) {
            button.disabled = true;
            button.setAttribute("aria-busy", "true");
        }
        const status = $("workspaceExportMessage");
        status.textContent = `Preparing ${format.toUpperCase()} download…`;
        status.classList.remove("is-error", "is-success");
        const exportController = new AbortController();
        const exportTimeoutId = window.setTimeout(() => exportController.abort(), 30000);

        try {
            const version = getCurrentVersion(output)?.version;
            const projectName = safeFilename(selectedProject.projectName || selectedProject.name);
            const versionLabel = version ? `-v${version}` : "";

            if (format === "json") {
                const blob = new Blob([JSON.stringify(approval, null, 2)], { type: "application/json;charset=utf-8" });
                triggerDownload(blob, `${projectName}-${safeFilename(output.title)}${versionLabel}.json`);
            } else if (id === "srs" && ["pdf", "docx"].includes(format)) {
                const mime = format === "pdf"
                    ? "application/pdf"
                    : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                const versionQuery = version ? `?versionNumber=${encodeURIComponent(version)}` : "";
                const response = await fetch(`${window.IntelliSEApi.baseUrl}/api/projects/${encodeURIComponent(projectId)}/srs/export/${format}${versionQuery}`, {
                    credentials: "include",
                    headers: { Accept: mime },
                    signal: exportController.signal
                });
                if (!response.ok) throw new Error(`The approved SRS ${format.toUpperCase()} export is unavailable. Please try again.`);
                if (!response.headers.get("content-type")?.includes(mime)) throw new Error("The export service returned an unexpected file type.");
                const blob = await response.blob();
                if (!blob.size) throw new Error("The export service returned an empty file.");
                triggerDownload(blob, `${projectName}-SRS${versionLabel}.${format}`);
            } else if (["context", "useCase", "activity", "object"].includes(id) && ["pdf", "png"].includes(format)) {
                const staging = element("div", "workspace-export-staging");
                document.body.appendChild(staging);
                try {
                    renderDiagram(staging, approval.data, id, false);
                    const svg = staging.querySelector("svg");
                    const exporter = window.IntelliSEDiagramExport;
                    const blob = format === "png"
                        ? await exporter.createPngBlob(svg)
                        : await exporter.createPdfBlob(svg);
                    exporter.download(blob, `${projectName}-${safeFilename(output.title)}${versionLabel}.${format}`);
                } finally {
                    staging.remove();
                }
            } else {
                throw new Error(`The ${format.toUpperCase()} export is not supported for this output.`);
            }

            status.textContent = `${output.title} ${format.toUpperCase()} downloaded.`;
            status.classList.add("is-success");
            window.IntelliSEFeedback?.showToast(`${output.title} downloaded.`, "success");
        } catch (error) {
            console.error(error);
            status.textContent = error.message || `Unable to download ${output.title}.`;
            status.classList.add("is-error");
            window.IntelliSEFeedback?.showToast(status.textContent, "error");
        } finally {
            window.clearTimeout(exportTimeoutId);
            isExporting = false;
            if (button) {
                button.disabled = false;
                button.removeAttribute("aria-busy");
            }
        }
    }

    function renderDeliverableCards() {
        const container = $("workspaceDeliverablesGrid");
        container.replaceChildren();
        const available = outputs.filter(output => approvedOutputs[output.id]);
        setText("workspaceDeliverablesCount", `${available.length} available`);

        available.forEach(output => {
            const approval = approvedOutputs[output.id];
            const version = getCurrentVersion(output);
            const card = element("article", "workspace-deliverable-card");
            const top = element("div", "workspace-deliverable-top");
            top.append(
                element("span", "workspace-deliverable-icon", output.id === "srs" ? "DOC" : output.id === "requirements" ? "REQ" : output.id === "sdlc" ? "PLAN" : output.id === "methodology" ? "METH" : "UML"),
                element("span", "workspace-approved-badge", "Approved")
            );

            const heading = element("h3", "", output.title);
            const description = element("p", "workspace-deliverable-description", output.description);
            const metadata = element("div", "workspace-deliverable-meta");
            const versionText = version?.version ? `Version ${version.version}` : "Version not recorded";
            const approvedDate = version?.approvedAt ? formatDate(version.approvedAt) : "Approval date not recorded";
            metadata.append(
                element("span", "", versionText),
                element("span", "", approvedDate),
                element("span", "", `Formats ${output.formats.map(format => format.toUpperCase()).join(" · ")}`)
            );

            const actions = element("div", "workspace-deliverable-actions");
            const viewButton = element("button", "workspace-secondary-button", "View details");
            viewButton.type = "button";
            viewButton.addEventListener("click", () => {
                openOutput(output.id, { navigate: true, scroll: true });
            });
            actions.appendChild(viewButton);

            output.formats.forEach(format => {
                const button = element("button", "workspace-download-format", `Download ${format.toUpperCase()}`);
                button.type = "button";
                button.addEventListener("click", () => downloadOutput(output.id, format, button));
                actions.appendChild(button);
            });

            card.append(top, heading, description, metadata, actions);
            container.appendChild(card);
        });
    }

    function openOutput(id, { navigate = false, scroll = false } = {}) {
        currentDiagramViewer?.destroy();
        currentDiagramViewer = null;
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
            "workspaceCurrentOutputApprovalDate",
            formatDate(currentVersion?.approvedAt)
        );

        renderOutput(
            $("workspaceOutputContent"),
            id,
            approval
        );

        updateExportButtons(output);

        if (navigate) {
            const next = `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`;
            if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== next) {
                window.history.pushState({ workspaceOutput: id }, "", next);
            }
        }
        if (scroll) {
            const heading = $("workspaceOutputTitle");
            const bounds = heading.getBoundingClientRect();
            if (bounds.top < 72 || bounds.bottom > window.innerHeight - 20) heading.scrollIntoView({ block: "start", behavior: "smooth" });
        }
    }

    // 11. Read Only Version History

    async function loadOutputHistory(output, signal) {
        const api = window.IntelliSEApi;
        const prefix = `/api/projects/${encodeURIComponent(projectId)}`;
        const local = getHistory(output);
        if (!["requirements", "srs"].includes(output.id)) return [...local].reverse();
        const endpoint = output.id === "requirements" ? `${prefix}/requirements/versions` : `${prefix}/srs/versions`;
        const summaries = await api.request(endpoint, { signal });
        if (!Array.isArray(summaries)) throw new Error("Version history returned an unexpected response.");
        const records = await Promise.all(summaries.map(async summary => {
            const version = summary.versionNumber;
            const key = `${output.id}:${version}`;
            if (!apiVersionDetails.has(key)) apiVersionDetails.set(key, api.request(`${endpoint}/${encodeURIComponent(version)}`, { signal }));
            let detail;
            try {
                detail = await apiVersionDetails.get(key);
            } catch (error) {
                apiVersionDetails.delete(key);
                throw error;
            }
            return output.id === "requirements"
                ? { version: detail.versionNumber, approvedAt: detail.approvedAtUtc, requirements: detail.requirements, data: detail.requirements }
                : { version: detail.versionNumber, approvedAt: detail.approvedAtUtc, content: detail.content, data: detail.content };
        }));
        const merged = new Map(local.map(version => [version.version, version]));
        records.forEach(version => merged.set(version.version, version));
        return [...merged.values()].sort((first, second) => second.version - first.version);
    }

    async function openVersionHistory() {
        const output = getOutput(currentOutput);
        if (!output) return;
        const container = $("workspaceVersionsList");
        container.replaceChildren(element("p", "workspace-history-loading", "Loading approved version history…"));
        $("workspaceVersionHistoryDialog").showModal();
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 15000);
        try {
            const history = await loadOutputHistory(output, controller.signal);
            container.replaceChildren();
            if (!history.length) {
                container.appendChild(element("p", "workspace-history-empty", "No approved versions are recorded for this output."));
                return;
            }
            const currentVersion = getCurrentVersion(output)?.version;
            history.forEach(version => {
                const item = element("article", "workspace-version-item");
                const isCurrent = version.version === currentVersion;
                item.append(element("h3", "", `Version ${version.version || "not recorded"}`));
                item.append(element("p", "", `Approved ${formatDate(version.approvedAt)}`));
                item.append(element("p", isCurrent ? "workspace-current-version" : "workspace-previous-version", isCurrent ? "Current approved version" : "Previous approved version"));
                const button = element("button", "workspace-secondary-button", "View approved version");
                button.type = "button";
                button.addEventListener("click", () => previewVersion(output, version));
                item.appendChild(button);
                container.appendChild(item);
            });
        } catch (error) {
            console.error("Unable to load approved version history.", error);
            container.replaceChildren(element("p", "workspace-history-error", "Approved version history could not be loaded. Close this panel and try again."));
        } finally {
            window.clearTimeout(timeoutId);
        }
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
                openOutput(button.dataset.output, { navigate: true, scroll: true });
            });
        });

        window.addEventListener("popstate", () => {
            const requested = decodeURIComponent(window.location.hash.slice(1));
            if (getOutput(requested)) openOutput(requested, { scroll: true });
        });

        $("workspaceVersionHistoryButton")
            .addEventListener(
                "click", openVersionHistory
            );

        $("workspaceExportPdfButton").addEventListener("click", event => {
            downloadOutput(currentOutput, "pdf", event.currentTarget);
        });
        $("workspaceExportDocxButton").addEventListener("click", event => {
            downloadOutput(currentOutput, "docx", event.currentTarget);
        });
        $("workspaceExportPngButton").addEventListener("click", event => {
            downloadOutput(currentOutput, "png", event.currentTarget);
        });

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

        $("closeWorkspaceDiagramFullscreen").addEventListener("click", () => $("workspaceDiagramFullscreenDialog").close());
        $("workspaceOutputContent").addEventListener("diagramfullscreen", event => {
            const dialog = $("workspaceDiagramFullscreenDialog");
            const title = $("workspaceDiagramFullscreenTitle");
            const content = $("workspaceDiagramFullscreenContent");
            title.textContent = `${getOutput(currentOutput)?.title || "Approved diagram"} · Approved`;
            content.replaceChildren(event.detail.svg.cloneNode(true));
            const fullscreenSvg = content.querySelector("svg");
            fullscreenSvg?.setAttribute("width", "100%");
            fullscreenSvg?.setAttribute("height", "100%");
            if (fullscreenSvg) {
                fullscreenSvg.style.width = "100%";
                fullscreenSvg.style.height = "100%";
            }
            dialog.showModal();
            if (fullscreenSvg && event.detail.bounds) {
                const box = window.IntelliSEDiagramZoom.getViewBoxForViewport(event.detail.bounds, event.detail.zoom || 1, content.clientWidth || 900, content.clientHeight || 570, event.detail.center || null, 12);
                fullscreenSvg.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
            }
        });
    }

    // 13. Initialization

    function initialize() {
        try {
            initializeEvents();

            if (!loadProjectInformation()) {
                return;
            }

            const requested = decodeURIComponent(window.location.hash.slice(1));
            const initialOutput = getOutput(requested) && approvedOutputs[requested] ? requested : "requirements";
            openOutput(initialOutput);

        } catch (error) {
            console.error(error);

            setWorkspaceState("error");

            setText(
                "workspaceErrorMessage",
                "Unable to load the approved project outputs."
            );
        }
    }

    setWorkspaceState("loading");
    const workspaceDataController = new AbortController();
    let workspaceDataTimeoutId;
    const workspaceDataTimeout = new Promise((_, reject) => {
        workspaceDataTimeoutId = window.setTimeout(() => reject(Object.assign(new Error("Workspace data timed out."), { code: "timeout" })), 15000);
    });
    try {
        await Promise.race([loadAuthoritativeRequirementsAndSrs(workspaceDataController.signal), workspaceDataTimeout]);
    } catch (error) {
        workspaceDataController.abort();
        throw error;
    } finally {
        window.clearTimeout(workspaceDataTimeoutId);
    }
    initialize();

    })();
}).catch(error => {
    console.error("Unable to initialize Project Workspace.", error);
    const message = error?.status === 401
        ? "Your session expired before the approved project records could be verified. Sign in and try again."
        : error?.status === 404
            ? "This project or one of its approved records is unavailable. Return to My Projects and select an available project."
            : error?.code === "timeout"
                ? "Verifying approved project records took too long. Check your connection and try again."
                : "Approved project records could not be verified. Check your connection and try again.";
    showWorkspaceContextError(message);
}).finally(() => {
    window.clearTimeout(workspaceContextTimeoutId);
});

document.getElementById("workspaceRetryButton")?.addEventListener("click", () => {
    window.location.reload();
});
