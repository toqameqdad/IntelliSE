
window.IntelliSEProjectContextReady.then(project => {
    if (!project) return;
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

    const projectId = selectedProject
        ? String(selectedProject.id)
        : null;

    const draftKey = `sdlcDraft_${projectId}`;
    const approvalKey = `approvedSdlc_${projectId}`;
    const historyKey = `sdlcHistory_${projectId}`;

    const methodologyDraftKey =
        `methodologyDraft_${projectId}`;

    const methodologyApprovalKey =
        `approvedMethodology_${projectId}`;

    let sdlcData = null;
    let dependencySnapshot = null;
    let selectedVersion = null;

    let isGenerating = false;
    let isRedistributing = false;
    let saveTimer = null;

    const clone = value =>
        JSON.parse(JSON.stringify(value));

    const equal = (first, second) =>
        JSON.stringify(first) === JSON.stringify(second);

    const delay = milliseconds =>
        new Promise(resolve =>
            setTimeout(resolve, milliseconds)
        );

    function setText(id, value) {
        $(id).textContent = value;
    }

    function show(id, visible = true) {
        $(id).hidden = !visible;
    }

    /* 1. Workflow Dependencies */

    function getDependencies() {
        const methodologyDraft = getStoredData(
            methodologyDraftKey, null
        );

        const methodologyApproval = getStoredData(
            methodologyApprovalKey, null
        );

        if (
            !methodologyDraft ||
            !methodologyApproval ||
            !methodologyApproval.dependencies ||
            !equal(
                methodologyDraft.data,
                methodologyApproval.data
            ) ||
            !equal(
                methodologyDraft.dependencies,
                methodologyApproval.dependencies
            )
        ) {
            return null;
        }

        const dependencies =
            methodologyApproval.dependencies;

        const requirements = getStoredData(
            `requirements_${projectId}`, null
        );

        const approvedRequirements = getStoredData(
            `approvedRequirements_${projectId}`, null
        );

        if (
            !Array.isArray(requirements) ||
            requirements.length === 0 ||
            !equal(requirements, approvedRequirements) ||
            !equal(requirements, dependencies.requirements) ||
            !equal(
                approvedRequirements,
                dependencies.approvedRequirements
            )
        ) {
            return null;
        }

        const srsDraft = getStoredData(
            `srsDraft_${projectId}`, null
        );

        const approvedSrs = getStoredData(
            `approvedSrs_${projectId}`, null
        );

        if (
            !srsDraft ||
            !approvedSrs ||
            !approvedSrs.content ||
            srsDraft.content !== approvedSrs.content ||
            approvedSrs.content !== dependencies.srsContent ||
            approvedSrs.requirements !==
                JSON.stringify(requirements)
        ) {
            return null;
        }

        const diagramTypes = [
            "context",
            "useCase",
            "activity",
            "object"
        ];

        for (const type of diagramTypes) {
            const draft = getStoredData(
                `diagramDraft_${projectId}_${type}`,
                null
            );

            const approval = getStoredData(
                `approvedDiagram_${projectId}_${type}`,
                null
            );

            const previous =
                dependencies.diagrams?.find(
                    diagram => diagram.type === type
                );

            if (
                !draft ||
                !approval ||
                !previous ||
                draft.srsContent !== approvedSrs.content ||
                approval.srsContent !== approvedSrs.content ||
                !equal(draft.data, approval.data) ||
                !equal(approval.data, previous.data) ||
                approval.approvedAt !== previous.approvedAt
            ) {
                return null;
            }
        }

        return clone(methodologyApproval);
    }

    function dependenciesAreValid() {
        const current = getDependencies();

        return (
            current !== null &&
            equal(current, dependencySnapshot)
        );
    }

    function getMethodologyName() {
        const data = dependencySnapshot?.data;

        if (!data) return "";

        return data.selectedMethodology === "Other"
            ? data.customMethodology.trim()
            : data.selectedMethodology;
    }

    function lockStage() {
        show("sdlcLockedSection");
        show("sdlcGenerationSection", false);
        show("sdlcEditorSection", false);
        show("sdlcLoading", false);
        show("sdlcError", false);

        setText(
            "sdlcMethodologyStatus",
            "Methodology Not Approved"
        );

        $("sdlcMethodologyStatus")
            .classList.remove("approved");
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
            "sdlcProjectName",
            selectedProject.projectName ||
            selectedProject.name ||
            "Untitled Project"
        );

        setText(
            "sdlcProjectDescription",
            selectedProject.projectDescription ||
            selectedProject.description ||
            "No description available."
        );

        dependencySnapshot = getDependencies();

        if (!dependencySnapshot) {
            lockStage();
            return false;
        }

        setText(
            "sdlcMethodologyName",
            getMethodologyName()
        );

        setText(
            "sdlcMethodologyStatus",
            "Approved"
        );

        $("sdlcMethodologyStatus")
            .classList.add("approved");

        show("sdlcLockedSection", false);

        return true;
    }

    /* 2. Methodology Phase Structures */

    const phaseStructures = {
        Waterfall: [
            ["Requirements Analysis", 15],
            ["System Design", 20],
            ["Implementation", 30],
            ["Testing", 20],
            ["Deployment", 5],
            ["Maintenance", 10]
        ],

        Agile: [
            ["Project Initiation", 10],
            ["Planning", 15],
            ["Design", 15],
            ["Development", 30],
            ["Testing", 20],
            ["Deployment and Review", 10]
        ],

        Spiral: [
            ["Planning", 20],
            ["Risk Analysis", 25],
            ["Engineering", 35],
            ["Evaluation", 20]
        ],
        Hybrid: [
            ["Governance and Requirements Baseline", 15],
            ["Architecture and Risk Discovery", 15],
            ["Iterative Feature Delivery", 30],
            ["Integration and System Validation", 25],
            ["Deployment and Transition", 15]
        ],

        Custom: [
            ["Planning", 20],
            ["Design", 20],
            ["Implementation", 30],
            ["Testing", 20],
            ["Review", 10]
        ]
    };

    function getPhaseStructure() {
        if (getMethodologyName() === "Hybrid") {
            const phases = dependencySnapshot?.data?.hybridPlan?.phases;
            if (Array.isArray(phases) && phases.length >= 2) return phases.map(phase => [phase.name, 100 / phases.length]);
        }
        return phaseStructures[getMethodologyName()] ||
            phaseStructures.Custom;
    }

    /* 3. Duration Allocation */

    function allocateWeeks(totalWeeks, weights) {
        const count = weights.length;

        if (
            !Number.isSafeInteger(totalWeeks) ||
            totalWeeks < count
        ) {
            throw new Error("Invalid total duration.");
        }

        if (!count) return [];

        const remaining = totalWeeks - count;

        const totalWeight = weights.reduce(
            (sum, weight) => sum + weight, 0
        );

        const allocations = weights.map(
            (weight, index) => {
                const exact =
                    remaining * weight / totalWeight;

                return {
                    index,
                    weeks: 1 + Math.floor(exact),
                    remainder: exact - Math.floor(exact)
                };
            }
        );

        let unallocated =
            totalWeeks -
            allocations.reduce(
                (sum, item) => sum + item.weeks, 0
            );

        const sorted = [...allocations].sort(
            (a, b) => b.remainder - a.remainder
        );

        for (
            let index = 0;
            unallocated > 0;
            index++, unallocated--
        ) {
            sorted[index % sorted.length].weeks++;
        }

        return allocations.map(item => item.weeks);
    }

    function getProjectText() {
        return (
            (selectedProject.projectName ||
                selectedProject.name || "") + " " +
            (selectedProject.projectDescription ||
                selectedProject.description || "")
        ).toLowerCase();
    }

    function getPhaseWeights() {
        const projectText = getProjectText();

        return getPhaseStructure().map(
            ([name, baseWeight]) => {
                let weight = baseWeight;

                if (
                    /security|payment|medical|critical/
                        .test(projectText) &&
                    /testing|risk/i.test(name)
                ) {
                    weight *= 1.5;
                }

                if (
                    /complex|integration|large/
                        .test(projectText) &&
                    /design|development|implementation|engineering/i
                        .test(name)
                ) {
                    weight *= 1.3;
                }

                return weight;
            }
        );
    }

    function estimateDuration() {
        const methodology = getMethodologyName();

        let duration = 16;

        if (methodology === "Waterfall") {
            duration = 20;
        }

        if (methodology === "Spiral") {
            duration = 24;
        }

        if (
            /complex|integration|enterprise|critical/
                .test(getProjectText())
        ) {
            duration += 4;
        }

        return duration;
    }

    /* 4. Mock Phase Content */

    function getPhaseContent(name) {
        if (
            /requirements|planning|initiation/i
                .test(name)
        ) {
            return {
                objectives: [
                    "Define the project scope and objectives.",
                    "Identify functional and non-functional requirements."
                ],
                activities: [
                    "Review the approved SRS.",
                    "Identify project stakeholders and constraints.",
                    "Prepare the development plan."
                ],
                deliverables: [
                    "Project scope document.",
                    "Requirements and planning documentation."
                ]
            };
        }

        if (/design/i.test(name)) {
            return {
                objectives: [
                    "Define the system architecture.",
                    "Design system components and interfaces."
                ],
                activities: [
                    "Review approved system diagrams.",
                    "Design the database and application architecture.",
                    "Define component interactions."
                ],
                deliverables: [
                    "System design document.",
                    "Architecture and interface specifications."
                ]
            };
        }

        if (/risk/i.test(name)) {
            return {
                objectives: [
                    "Identify potential project risks.",
                    "Evaluate and reduce critical risks."
                ],
                activities: [
                    "Analyze technical and operational risks.",
                    "Define risk mitigation strategies."
                ],
                deliverables: [
                    "Risk assessment report.",
                    "Risk mitigation plan."
                ]
            };
        }

        if (
            /development|implementation|engineering/i
                .test(name)
        ) {
            return {
                objectives: [
                    "Implement the approved system requirements.",
                    "Develop and integrate system components."
                ],
                activities: [
                    "Implement application features.",
                    "Integrate system components.",
                    "Perform unit testing."
                ],
                deliverables: [
                    "Implemented system components.",
                    "Source code and unit test results."
                ]
            };
        }

        if (/testing/i.test(name)) {
            return {
                objectives: [
                    "Verify system functionality.",
                    "Validate compliance with approved requirements."
                ],
                activities: [
                    "Prepare and execute test cases.",
                    "Perform integration and system testing.",
                    "Identify and resolve defects."
                ],
                deliverables: [
                    "Test cases and test results.",
                    "Defect and validation reports."
                ]
            };
        }

        if (/deployment/i.test(name)) {
            return {
                objectives: [
                    "Prepare the system for release.",
                    "Validate deployment readiness."
                ],
                activities: [
                    "Configure the deployment environment.",
                    "Deploy the application.",
                    "Review the released system."
                ],
                deliverables: [
                    "Deployed application.",
                    "Deployment and release documentation."
                ]
            };
        }

        if (/maintenance/i.test(name)) {
            return {
                objectives: [
                    "Maintain system reliability.",
                    "Address post-deployment issues."
                ],
                activities: [
                    "Monitor system performance.",
                    "Resolve reported issues.",
                    "Apply necessary updates."
                ],
                deliverables: [
                    "Maintenance documentation.",
                    "System updates."
                ]
            };
        }

        return {
            objectives: [
                "Evaluate project outcomes.",
                "Identify areas for improvement."
            ],
            activities: [
                "Review completed deliverables.",
                "Collect feedback.",
                "Evaluate project performance."
            ],
            deliverables: [
                "Evaluation report.",
                "Improvement recommendations."
            ]
        };
    }

    /* 5. Mock SDLC Generation */

    async function requestSdlcPlan(duration) {
        await delay(1000);

        const totalDurationWeeks =
            duration === null
                ? estimateDuration()
                : duration;

        const structure = getPhaseStructure();
        const hybridPlan = getMethodologyName() === "Hybrid" ? dependencySnapshot?.data?.hybridPlan : null;

        const durations = allocateWeeks(
            totalDurationWeeks,
            getPhaseWeights()
        );

        return {
            methodology: getMethodologyName(),
            totalDurationWeeks,
            ...(hybridPlan ? { hybridMethodologyPlan: clone(hybridPlan) } : {}),

            phases: structure.map(([name], index) => {
                const hybridPhase = hybridPlan?.phases?.find(phase => phase.name === name);
                return {
                    name,
                    ...(hybridPhase ? { objectives: clone(hybridPhase.objectives), activities: clone(hybridPhase.developmentActivities), deliverables: clone(hybridPhase.deliverables), reviewCheckpoints: clone(hybridPhase.reviewAndApprovalCheckpoints) } : getPhaseContent(name)),
                    estimatedDurationWeeks: durations[index]
                };
            })
        };
    }

    /* 6. Duration Selection */

    function getDurationMode() {
        return document.querySelector(
            'input[name="durationMode"]:checked'
        )?.value || "estimated";
    }

    function updateDurationMode() {
        show(
            "manualDurationSection",
            getDurationMode() === "manual"
        );

        setText("sdlcDurationError", "");
        show("sdlcDurationError", false);
    }

    function getRequestedDuration() {
        if (getDurationMode() === "estimated") {
            return null;
        }

        const duration = Number(
            $("projectDurationWeeks").value
        );

        const minimum = getPhaseStructure().length;

        if (
            !Number.isSafeInteger(duration) ||
            duration < minimum
        ) {
            throw new Error(
                `Enter a whole number of at least ${minimum} weeks.`
            );
        }

        return duration;
    }

    /* 7. Plan Validation */

    function getApproval() {
        return getStoredData(approvalKey, null);
    }

    function getSavedDraft() {
        return getStoredData(draftKey, null);
    }

    function isApproved() {
        const approval = getApproval();
        const draft = getSavedDraft();

        return Boolean(
            sdlcData &&
            approval &&
            draft &&
            equal(
                approval.dependencies,
                dependencySnapshot
            ) &&
            equal(
                draft.dependencies,
                dependencySnapshot
            ) &&
            equal(approval.data, sdlcData) &&
            equal(draft.data, sdlcData)
        );
    }

    function isValidPlan(data = sdlcData) {
        if (
            !data ||
            data.methodology !== getMethodologyName() ||
            !Array.isArray(data.phases) ||
            !Number.isSafeInteger(data.totalDurationWeeks)
        ) {
            return false;
        }

        const structure = getPhaseStructure();

        if (data.phases.length !== structure.length) {
            return false;
        }

        let total = 0;

        for (
            let index = 0;
            index < data.phases.length;
            index++
        ) {
            const phase = data.phases[index];

            if (
                phase.name !== structure[index][0] ||
                !Number.isSafeInteger(
                    phase.estimatedDurationWeeks
                ) ||
                phase.estimatedDurationWeeks < 1
            ) {
                return false;
            }

            for (const field of [
                "objectives",
                "activities",
                "deliverables"
            ]) {
                if (
                    !Array.isArray(phase[field]) ||
                    !phase[field].length ||
                    !phase[field].every(
                        item =>
                            typeof item === "string" &&
                            item.trim().length > 0
                    )
                ) {
                    return false;
                }
            }

            total += phase.estimatedDurationWeeks;
        }

        return total === data.totalDurationWeeks;
    }

    /* 8. Autosave */

    function saveSdlc() {
        if (!sdlcData) return false;

        clearTimeout(saveTimer);

        setText("sdlcSaveStatus", "Saving...");

        try {
            localStorage.setItem(
                draftKey,
                JSON.stringify({
                    data: sdlcData,
                    dependencies: dependencySnapshot,
                    updatedAt: new Date().toISOString()
                })
            );

            saveTimer = setTimeout(() => {
                setText(
                    "sdlcSaveStatus",
                    "All changes saved"
                );
            }, 300);

            return true;

        } catch (error) {
            console.error(error);

            setText("sdlcSaveStatus", "Save failed");

            return false;
        }
    }

    function loadSavedSdlc() {
        const saved = getSavedDraft();

        if (
            !saved ||
            !saved.data ||
            !equal(
                saved.dependencies,
                dependencySnapshot
            )
        ) {
            return false;
        }

        sdlcData = clone(saved.data);

        show("sdlcGenerationSection", false);
        show("sdlcEditorSection");

        renderSdlc();

        setText(
            "sdlcSaveStatus",
            "All changes saved"
        );

        return true;
    }

    /* 9. Generate Plan */

    async function generateSdlc() {
        if (isGenerating || isApproved()) return;

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        let duration;

        try {
            duration = getRequestedDuration();

        } catch (error) {
            setText(
                "sdlcDurationError",
                error.message
            );

            show("sdlcDurationError");

            return;
        }

        isGenerating = true;

        show("sdlcGenerationSection", false);
        show("sdlcEditorSection", false);
        show("sdlcError", false);
        show("sdlcLoading");

        try {
            const plan =
                await requestSdlcPlan(duration);

            if (!dependenciesAreValid()) {
                lockStage();
                return;
            }

            if (!isValidPlan(plan)) {
                throw new Error("Invalid SDLC plan.");
            }

            sdlcData = plan;

            saveSdlc();

            show("sdlcEditorSection");

            renderSdlc();

        } catch (error) {
            console.error(error);

            setText(
                "sdlcErrorMessage",
                "Unable to generate the SDLC plan. Please try again."
            );

            show("sdlcError");

        } finally {
            isGenerating = false;

            show("sdlcLoading", false);

            if (sdlcData) {
                updateButtons();
            }
        }
    }

    /* 10. Rendering Helpers */

    function createElement(
        tag,
        className = "",
        text = ""
    ) {
        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        element.textContent = text;

        return element;
    }

    function renderTimeline() {
        const container = $("sdlcTimeline");

        container.replaceChildren();

        const total = sdlcData.totalDurationWeeks;

        const timeline = createElement("div", "sdlc-timeline-inner");
        timeline.style.setProperty("--week-count", String(total));

        const weekHeader = createElement("div", "sdlc-timeline-week-header");
        weekHeader.appendChild(createElement("span", "sdlc-timeline-label", "Phase"));
        const weekTrack = createElement("div", "sdlc-timeline-week-track");
        const markerStep = Math.max(1, Math.ceil(total / 12));
        for (let week = 1; week <= total; week += markerStep) {
            const marker = createElement("span", "", `W${week}`);
            marker.style.left = `${((week - 1) / total) * 100}%`;
            weekTrack.appendChild(marker);
        }
        if (total > 1 && (total - 1) % markerStep !== 0) {
            const marker = createElement("span", "", `W${total}`);
            marker.style.left = "100%";
            marker.style.transform = "translateX(-100%)";
            weekTrack.appendChild(marker);
        }
        weekHeader.appendChild(weekTrack);
        timeline.appendChild(weekHeader);

        let elapsed = 0;

        sdlcData.phases.forEach(phase => {
            const duration =
                phase.estimatedDurationWeeks;

            const row = createElement(
                "div", "sdlc-timeline-row"
            );

            const label = createElement(
                "span",
                "sdlc-timeline-label",
                phase.name
            );

            const track = createElement(
                "div", "sdlc-timeline-track"
            );

            const bar = createElement(
                "div", "sdlc-timeline-bar"
            );

            bar.style.left =
                `${elapsed / total * 100}%`;

            bar.style.width =
                `${duration / total * 100}%`;

            const durationLabel = createElement(
                "span",
                "sdlc-timeline-duration",
                `Week ${elapsed + 1}–${elapsed + duration}`
            );

            track.append(bar, durationLabel);
            row.append(label, track);

            timeline.appendChild(row);

            elapsed += duration;
        });

        container.appendChild(timeline);
    }

    /* 11. Editable Phase Content */

    function createContentField(
        phaseIndex,
        field,
        label
    ) {
        const wrapper = createElement(
            "div", `sdlc-phase-field sdlc-phase-field-${field}`
        );

        const fieldId =
            `phase-${phaseIndex}-${field}`;

        const fieldLabel = createElement(
            "label", "", label
        );

        fieldLabel.htmlFor = fieldId;

        const textarea = createElement("textarea");

        textarea.id = fieldId;
        textarea.rows = 4;

        textarea.value =
            sdlcData.phases[phaseIndex][field]
                .join("\n");

        textarea.readOnly = isApproved();

        textarea.disabled = isRedistributing;

        textarea.addEventListener("input", () => {
            if (isApproved() || isRedistributing) {
                return;
            }

            if (!dependenciesAreValid()) {
                lockStage();
                return;
            }

            sdlcData.phases[phaseIndex][field] =
                textarea.value
                    .split("\n")
                    .map(item => item.trim())
                    .filter(Boolean);

            saveSdlc();
            updateButtons();
        });

        wrapper.append(fieldLabel, textarea);

        return wrapper;
    }

    function createDurationField(phaseIndex) {
        const wrapper = createElement(
            "div", "sdlc-phase-field"
        );

        const fieldId =
            `phase-${phaseIndex}-duration`;

        const label = createElement(
            "label",
            "",
            "Estimated Duration"
        );

        label.htmlFor = fieldId;

        const input = createElement("input");

        input.id = fieldId;
        input.type = "number";
        input.min = "1";
        input.step = "1";

        input.max = String(
            sdlcData.totalDurationWeeks -
            sdlcData.phases.length + 1
        );

        input.value = String(
            sdlcData.phases[phaseIndex]
                .estimatedDurationWeeks
        );

        const durationControl = createElement(
            "div",
            "sdlc-duration-control"
        );
        const durationUnit = createElement(
            "span",
            "sdlc-duration-unit",
            "weeks"
        );
        input.setAttribute("aria-describedby", `${fieldId}-unit`);
        durationUnit.id = `${fieldId}-unit`;
        durationControl.append(input, durationUnit);

        input.disabled =
            isApproved() || isRedistributing;

        input.addEventListener("change", () => {
            redistributeDuration(
                phaseIndex,
                Number(input.value)
            );
        });

        wrapper.append(label, durationControl);

        return wrapper;
    }

    function renderPhases() {
        const container = $("sdlcPhasesContainer");

        const expandedIndexes = new Set(
            [...container.querySelectorAll(".sdlc-phase-card[open]")]
                .map(card => Number(card.dataset.phaseIndex))
        );
        if (!container.children.length && sdlcData.phases.length) {
            expandedIndexes.add(0);
        }

        container.replaceChildren();

        sdlcData.phases.forEach((phase, index) => {
            const card = createElement("details", "sdlc-phase-card");
            card.dataset.phaseIndex = String(index);
            card.open = expandedIndexes.has(index);

            const header = createElement("summary", "sdlc-phase-header");
            const heading = createElement("span", "sdlc-phase-heading");
            heading.append(
                createElement("span", "sdlc-phase-number", String(index + 1)),
                createElement("span", "sdlc-phase-name", phase.name)
            );

            const objectives = Array.isArray(phase.objectives)
                ? phase.objectives.join(" · ")
                : String(phase.objectives || "");
            const summary = objectives.length > 140
                ? `${objectives.slice(0, 137).trimEnd()}…`
                : objectives;

            header.append(
                heading,
                createElement("span", "sdlc-phase-summary", summary || "Objectives to be defined"),
                createElement("span", "sdlc-phase-duration", `${phase.estimatedDurationWeeks} weeks`),
                createElement("span", "sdlc-phase-chevron", "⌄")
            );

            const body = createElement("div", "sdlc-phase-body");

            body.append(

                createContentField(
                    index,
                    "objectives",
                    "Objectives"
                ),

                createContentField(
                    index,
                    "activities",
                    "Activities"
                ),

                createContentField(
                    index,
                    "deliverables",
                    "Deliverables"
                ),

                createDurationField(index)
            );

            card.append(header, body);
            container.appendChild(card);
        });
    }

    /* 12. Duration Redistribution */

    async function requestRedistribution(
        changedIndex,
        newDuration
    ) {
        await delay(600);

        const weights = getPhaseWeights();

        const remainingWeeks =
            sdlcData.totalDurationWeeks - newDuration;

        const remainingWeights = weights.filter(
            (_, index) => index !== changedIndex
        );

        const remainingDurations = allocateWeeks(
            remainingWeeks,
            remainingWeights
        );

        let nextIndex = 0;

        return sdlcData.phases.map((phase, index) => ({
            ...phase,

            estimatedDurationWeeks:
                index === changedIndex
                    ? newDuration
                    : remainingDurations[nextIndex++]
        }));
    }

    async function redistributeDuration(
        changedIndex,
        newDuration
    ) {
        if (
            !sdlcData ||
            isApproved() ||
            isRedistributing
        ) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        const maximum =
            sdlcData.totalDurationWeeks -
            sdlcData.phases.length + 1;

        if (
            !Number.isSafeInteger(newDuration) ||
            newDuration < 1 ||
            newDuration > maximum
        ) {
            setText(
                "sdlcRedistributionMessage",
                `Enter a duration between 1 and ${maximum} weeks.`
            );

            show("sdlcRedistributionMessage");

            renderPhases();

            return;
        }

        if (
            newDuration ===
            sdlcData.phases[changedIndex]
                .estimatedDurationWeeks
        ) {
            return;
        }

        isRedistributing = true;

        show("sdlcRedistributionLoading");
        show("sdlcRedistributionMessage", false);

        renderPhases();
        updateButtons();

        try {
            const phases =
                await requestRedistribution(
                    changedIndex,
                    newDuration
                );

            if (!dependenciesAreValid()) {
                lockStage();
                return;
            }

            const updatedPlan = {
                ...sdlcData,
                phases
            };

            const total = phases.reduce(
                (sum, phase) =>
                    sum + phase.estimatedDurationWeeks,
                0
            );

            if (
                total !== sdlcData.totalDurationWeeks
            ) {
                throw new Error(
                    "Invalid redistributed duration."
                );
            }

            sdlcData = updatedPlan;

            saveSdlc();

            setText(
                "sdlcRedistributionMessage",
                "Phase durations redistributed successfully. " +
                `Total duration remains ${total} weeks.`
            );

            show("sdlcRedistributionMessage");

        } catch (error) {
            console.error(error);

            setText(
                "sdlcRedistributionMessage",
                "Unable to redistribute phase durations."
            );

            show("sdlcRedistributionMessage");

        } finally {
            isRedistributing = false;

            show("sdlcRedistributionLoading", false);

            renderSdlc();
        }
    }

    /* 13. Review and Buttons */

    function updateReview() {
        const approved = isApproved();

        const status = approved
            ? "Approved"
            : "Draft";

        setText("sdlcStatus", status);
        setText("sdlcReviewStatus", status);

        $("sdlcStatus").classList.toggle(
            "approved",
            approved
        );

        setText(
            "sdlcReviewDuration",
            `${sdlcData.totalDurationWeeks} Weeks`
        );

        const approval = getApproval();

        setText(
            "sdlcVersionNumber",
            approved && approval
                ? `Version ${approval.version}`
                : "Unapproved Draft"
        );
    }

    function updateButtons() {
        const approved = isApproved();

        const button = $("approveSdlcButton");

        button.disabled =
            isGenerating ||
            isRedistributing ||
            (!approved && !isValidPlan());

        button.textContent = approved
            ? "Continue to Workspace"
            : "Approve & Continue";

        $("sdlcVersionHistoryButton").disabled =
            isGenerating || isRedistributing;

        setText(
            "sdlcEditingInstructions",
            approved
                ? "This approved SDLC plan is read only."
                : "Edit phase objectives, activities, deliverables, " +
                  "and durations before approval. " +
                  "The total project duration remains unchanged."
        );
    }

    function renderSdlc() {
        if (!sdlcData) return;

        setText(
            "sdlcPlanMethodology",
            sdlcData.methodology
        );

        setText(
            "sdlcTotalDuration",
            `${sdlcData.totalDurationWeeks} Weeks`
        );

        setText(
            "sdlcPhaseCount",
            String(sdlcData.phases.length)
        );

        renderTimeline();
        renderPhases();
        updateReview();
        updateButtons();
    }

    /* 14. Version History Storage */

    function getVersionHistory() {
        const history = getStoredData(
            historyKey, []
        );

        return Array.isArray(history)
            ? history
            : [];
    }

    function saveApprovedVersion() {
        const history = getVersionHistory();

        const previousHistory =
            localStorage.getItem(historyKey);

        const nextVersion = history.reduce(
            (maximum, version) =>
                Math.max(maximum, version.version),
            0
        ) + 1;

        const version = {
            version: nextVersion,
            data: clone(sdlcData),
            dependencies: clone(dependencySnapshot),
            approvedAt: new Date().toISOString()
        };

        try {
            localStorage.setItem(
                historyKey,
                JSON.stringify([...history, version])
            );

            localStorage.setItem(
                approvalKey,
                JSON.stringify(version)
            );

            return true;

        } catch (error) {
            console.error(error);

            try {
                if (previousHistory === null) {
                    localStorage.removeItem(historyKey);
                } else {
                    localStorage.setItem(
                        historyKey,
                        previousHistory
                    );
                }

            } catch (rollbackError) {
                console.error(rollbackError);
            }

            return false;
        }
    }

    /* 15. Version History Viewer */

    function openVersionHistory() {
        const container = $("sdlcVersionsList");

        container.replaceChildren();

        const history =
            [...getVersionHistory()].reverse();

        const approval = getApproval();

        if (!history.length) {
            container.appendChild(
                createElement(
                    "p",
                    "",
                    "No approved versions yet."
                )
            );
        }

        history.forEach(version => {
            const item = createElement(
                "div", "sdlc-version-item"
            );

            const current =
                approval &&
                approval.version === version.version &&
                isApproved();

            const outdated = !equal(
                version.dependencies,
                dependencySnapshot
            );

            let status = current
                ? "Current Version"
                : "Previous Version";

            if (outdated) {
                status += " - Outdated Dependencies";
            }

            item.append(
                createElement(
                    "h3",
                    "",
                    `Version ${version.version}`
                ),

                createElement(
                    "p",
                    "",
                    "Approved: " +
                    new Date(
                        version.approvedAt
                    ).toLocaleString("en-US")
                ),

                createElement("p", "", status),

                createElement(
                    "p",
                    "",
                    `${version.data.methodology} — ` +
                    `${version.data.totalDurationWeeks} Weeks`
                )
            );

            const button = createElement(
                "button",
                "secondary-button",
                "View Version"
            );

            button.type = "button";

            button.addEventListener("click", () => {
                previewVersion(version);
            });

            item.appendChild(button);
            container.appendChild(item);
        });

        $("sdlcVersionHistoryDialog").showModal();
    }

    /* 16. Version Preview */

    function appendPreviewField(
        container,
        label,
        value
    ) {
        const paragraph = createElement("p");

        paragraph.append(
            createElement(
                "strong",
                "",
                label + ": "
            ),
            document.createTextNode(String(value))
        );

        container.appendChild(paragraph);
    }

    function previewVersion(version) {
        selectedVersion = version;

        setText(
            "sdlcVersionPreviewTitle",
            `SDLC Plan - Version ${version.version}`
        );

        const container =
            $("sdlcVersionPreviewContent");

        container.replaceChildren();

        const data = version.data;

        appendPreviewField(
            container,
            "Methodology",
            data.methodology
        );

        appendPreviewField(
            container,
            "Total Duration",
            `${data.totalDurationWeeks} Weeks`
        );

        appendPreviewField(
            container,
            "Approval Date",
            new Date(
                version.approvedAt
            ).toLocaleString("en-US")
        );

        data.phases.forEach((phase, index) => {
            const card = createElement(
                "div", "sdlc-phase-card"
            );

            card.appendChild(
                createElement(
                    "h3",
                    "",
                    `${index + 1}. ${phase.name}`
                )
            );

            appendPreviewField(
                card,
                "Estimated Duration",
                `${phase.estimatedDurationWeeks} Weeks`
            );

            const fields = [
                ["Objectives", phase.objectives],
                ["Activities", phase.activities],
                ["Deliverables", phase.deliverables]
            ];

            fields.forEach(([label, items]) => {
                card.appendChild(
                    createElement("h4", "", label)
                );

                const list = createElement("ul");

                items.forEach(item => {
                    list.appendChild(
                        createElement("li", "", item)
                    );
                });

                card.appendChild(list);
            });

            container.appendChild(card);
        });

        const canRestore =
            equal(
                version.dependencies,
                dependencySnapshot
            ) &&
            isValidPlan(version.data);

        $("restoreSdlcVersionButton").disabled =
            !canRestore;

        if (!canRestore) {
            container.appendChild(
                createElement(
                    "p",
                    "",
                    "This version cannot currently be restored " +
                    "because its approved dependencies have changed."
                )
            );
        }

        $("sdlcVersionHistoryDialog").close();

        $("sdlcVersionPreviewDialog").showModal();
    }

    /* 17. Restore Version */

    async function restoreVersion() {
        if (
            !selectedVersion ||
            isGenerating ||
            isRedistributing
        ) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        if (
            !equal(
                selectedVersion.dependencies,
                dependencySnapshot
            ) ||
            !isValidPlan(selectedVersion.data)
        ) {
            return;
        }

        const confirmed = await window.IntelliSEFeedback.confirmInline(
            "Restore this version as a new approved version? " +
            "All previous versions will be preserved.", { acceptText: "Restore" }
        );

        if (!confirmed) return;

        const previousData = clone(sdlcData);

        const previousDraft =
            localStorage.getItem(draftKey);

        sdlcData = clone(selectedVersion.data);

        try {
            if (
                !saveSdlc() ||
                !saveApprovedVersion()
            ) {
                throw new Error(
                    "Unable to restore version."
                );
            }

        } catch (error) {
            sdlcData = previousData;

            try {
                if (previousDraft === null) {
                    localStorage.removeItem(draftKey);
                } else {
                    localStorage.setItem(
                        draftKey,
                        previousDraft
                    );
                }

            } catch (storageError) {
                console.error(storageError);
            }

            clearTimeout(saveTimer);

            setText("sdlcSaveStatus", "Save failed");

            window.IntelliSEFeedback?.showToast("Unable to restore the version.");

            console.error(error);

            return;
        }

        $("sdlcVersionPreviewDialog").close();

        selectedVersion = null;

        renderSdlc();

        setText(
            "sdlcApprovalMessage",
            "Version restored successfully."
        );
    }

    /* 18. Approval and Navigation */

    function continueToWorkspace() {
        if (
            !dependenciesAreValid() ||
            !isApproved()
        ) {
            return;
        }

        window.location.href = window.IntelliSERoutes.projectUrl(
            window.IntelliSERoutes.workspace,
            projectId
        );
    }

    function approveSdlc() {
        if (isGenerating || isRedistributing) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        if (isApproved()) {
            continueToWorkspace();
            return;
        }

        if (!isValidPlan()) {
            setText(
                "sdlcApprovalMessage",
                "Complete all phase details before approval."
            );

            return;
        }

        if (!saveSdlc()) {
            return;
        }

        if (!saveApprovedVersion()) {
            setText(
                "sdlcApprovalMessage",
                "Approval failed. Please try again."
            );

            return;
        }

        renderSdlc();

        continueToWorkspace();
    }

    /* 19. Event Listeners */

    function initializeEvents() {
        document.querySelectorAll(
            'input[name="durationMode"]'
        ).forEach(input => {
            input.addEventListener(
                "change",
                updateDurationMode
            );
        });

        $("projectDurationWeeks")
            .addEventListener("input", () => {
                setText("sdlcDurationError", "");
                show("sdlcDurationError", false);
            });

        $("generateSdlcButton")
            .addEventListener(
                "click",
                generateSdlc
            );

        $("retrySdlcButton")
            .addEventListener("click", () => {
                show("sdlcError", false);
                show("sdlcGenerationSection");
            });

        $("approveSdlcButton")
            .addEventListener(
                "click",
                approveSdlc
            );

        $("sdlcVersionHistoryButton")
            .addEventListener(
                "click",
                openVersionHistory
            );

        $("closeSdlcHistoryButton")
            .addEventListener("click", () => {
                $("sdlcVersionHistoryDialog").close();
            });

        $("closeSdlcPreviewButton")
            .addEventListener("click", () => {
                $("sdlcVersionPreviewDialog").close();
            });

        $("restoreSdlcVersionButton")
            .addEventListener(
                "click",
                restoreVersion
            );
    }

    /* 20. Initialization */

    function initialize() {
        if (!loadProjectInformation()) {
            return;
        }

        initializeEvents();

        updateDurationMode();

        if (!loadSavedSdlc()) {
            show("sdlcGenerationSection");
        }
    }

    initialize();

    })();
});
