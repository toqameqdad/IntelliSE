
(function () {
    "use strict";

    const $ = id => document.getElementById(id);

    const diagramTypes = [
        "context",
        "useCase",
        "activity",
        "object"
    ];

    const supportedMethodologies = [
        "Agile",
        "Waterfall",
        "Spiral"
    ];

    const storedProject = getStoredData(
        "selectedIntelliSEProject", null
    );

    const selectedProject = storedProject
        ? projects.find(project =>
            String(project.id) === String(storedProject.id)
        )
        : null;

    const projectId = selectedProject
        ? selectedProject.id
        : null;

    const draftKey = `methodologyDraft_${projectId}`;
    const approvalKey = `approvedMethodology_${projectId}`;
    const historyKey = `methodologyHistory_${projectId}`;

    let methodologyData = null;
    let dependencySnapshot = null;
    let selectedVersion = null;
    let isGenerating = false;
    let isAnalyzing = false;
    let analysisRequestId = 0;
    let saveTimer = null;

    function clone(data) {
        return JSON.parse(JSON.stringify(data));
    }

    function equal(first, second) {
        return JSON.stringify(first) === JSON.stringify(second);
    }

    function setText(id, value) {
        $(id).textContent = value;
    }

    function show(id, visible = true) {
        $(id).hidden = !visible;
    }

    function delay(milliseconds) {
        return new Promise(resolve => {
            setTimeout(resolve, milliseconds);
        });
    }

    // ========================================
    // Workflow Dependencies
    // ========================================

    function getDependencies() {
        const requirements = getStoredData(
            `requirements_${projectId}`, null
        );

        const approvedRequirements = getStoredData(
            `approvedRequirements_${projectId}`, null
        );

        const srsDraft = getStoredData(
            `srsDraft_${projectId}`, null
        );

        const approvedSrs = getStoredData(
            `approvedSrs_${projectId}`, null
        );

        if (
            !requirements ||
            !approvedRequirements ||
            !srsDraft ||
            !approvedSrs
        ) {
            return null;
        }

        if (
            !approvedSrs.content ||
            srsDraft.content !== approvedSrs.content
        ) {
            return null;
        }

        const diagrams = [];

        for (const type of diagramTypes) {
            const draft = getStoredData(
                `diagramDraft_${projectId}_${type}`, null
            );

            const approval = getStoredData(
                `approvedDiagram_${projectId}_${type}`, null
            );

            if (!draft || !approval) {
                return null;
            }

            if (
                draft.srsContent !== approvedSrs.content ||
                approval.srsContent !== approvedSrs.content ||
                !equal(draft.data, approval.data)
            ) {
                return null;
            }

            diagrams.push({
                type,
                data: approval.data,
                approvedAt: approval.approvedAt
            });
        }

        return {
            requirements,
            approvedRequirements,
            srsContent: approvedSrs.content,
            diagrams
        };
    }

    function dependenciesAreValid() {
        const currentDependencies = getDependencies();

        return (
            currentDependencies !== null &&
            equal(currentDependencies, dependencySnapshot)
        );
    }

    function lockStage() {
        analysisRequestId++;
        isAnalyzing = false;

        show("methodologyLockedSection");
        show("methodologyGenerationSection", false);
        show("methodologyEditorSection", false);
        show("methodologyLoading", false);
        show("methodologyError", false);

        const status = $("methodologyDiagramsStatus");

        status.textContent = "Diagrams Not Approved";
        status.classList.remove("approved");
        status.classList.add("locked");
    }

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
            "methodologyProjectName",
            selectedProject.projectName ||
            selectedProject.name ||
            "Untitled Project"
        );

        setText(
            "methodologyProjectDescription",
            selectedProject.projectDescription ||
            selectedProject.description ||
            "No description available."
        );

        dependencySnapshot = getDependencies();

        if (!dependencySnapshot) {
            lockStage();
            return false;
        }

        const status = $("methodologyDiagramsStatus");

        status.textContent = "Diagrams Approved";
        status.classList.remove("locked");
        status.classList.add("approved");

        show("methodologyLockedSection", false);

        return true;
    }

    // ========================================
    // Draft and Approval
    // ========================================

    function getSavedDraft() {
        return getStoredData(draftKey, null);
    }

    function getApproval() {
        return getStoredData(approvalKey, null);
    }

    function isApproved() {
        const approval = getApproval();
        const draft = getSavedDraft();

        return Boolean(
            methodologyData &&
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
            equal(approval.data, methodologyData) &&
            equal(draft.data, methodologyData)
        );
    }

    function saveMethodology() {
        if (!methodologyData) {
            return false;
        }

        clearTimeout(saveTimer);

        setText("methodologySaveStatus", "Saving...");

        try {
            localStorage.setItem(
                draftKey,
                JSON.stringify({
                    data: methodologyData,
                    dependencies: dependencySnapshot,
                    updatedAt: new Date().toISOString()
                })
            );

            saveTimer = setTimeout(() => {
                setText(
                    "methodologySaveStatus",
                    "All changes saved"
                );
            }, 300);

            return true;

        } catch (error) {
            console.error(error);

            setText(
                "methodologySaveStatus",
                "Save failed"
            );

            return false;
        }
    }

    function loadSavedMethodology() {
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

        methodologyData = clone(saved.data);

        showMethodologyEditor();

        setText(
            "methodologySaveStatus",
            "All changes saved"
        );

        return true;
    }

    // ========================================
    // Mock AI Recommendation
    // Replace with Backend API later
    // ========================================

    async function requestRecommendation() {
        await delay(1000);

        const projectText = (
            (selectedProject.projectName ||
                selectedProject.name || "") + " " +
            (selectedProject.projectDescription ||
                selectedProject.description || "")
        ).toLowerCase();

        if (
            /high.risk|critical|complex risks|risk management/
                .test(projectText)
        ) {
            return {
                methodology: "Spiral",
                rationale:
                    "Spiral is recommended because the project " +
                    "requires iterative development with continuous " +
                    "risk identification and evaluation."
            };
        }

        if (
            /fixed requirements|stable requirements|sequential/
                .test(projectText)
        ) {
            return {
                methodology: "Waterfall",
                rationale:
                    "Waterfall is recommended because the project " +
                    "has stable requirements and benefits from " +
                    "clearly defined sequential development phases."
            };
        }

        return {
            methodology: "Agile",
            rationale:
                "Agile is recommended because iterative development " +
                "supports continuous feedback, incremental delivery, " +
                "and adaptation to changing project requirements."
        };
    }

    async function generateRecommendation() {
        if (isGenerating) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        if (isApproved()) {
            return;
        }

        isGenerating = true;

        show("methodologyGenerationSection", false);
        show("methodologyEditorSection", false);
        show("methodologyError", false);
        show("methodologyLoading");

        try {
            const recommendation =
                await requestRecommendation();

            if (!dependenciesAreValid()) {
                lockStage();
                return;
            }

            methodologyData = {
                recommendedMethodology:
                    recommendation.methodology,

                rationale:
                    recommendation.rationale,

                selectedMethodology:
                    recommendation.methodology,

                customMethodology: "",

                compatibility: {
                    status: "recommended",
                    message:
                        "The recommended methodology is selected."
                },

                warningAccepted: false
            };

            saveMethodology();
            showMethodologyEditor();

        } catch (error) {
            console.error(error);

            setText(
                "methodologyErrorMessage",
                "Unable to generate a recommendation. Please try again."
            );

            show("methodologyError");

        } finally {
            isGenerating = false;
            show("methodologyLoading", false);
        }
    }

    // ========================================
    // Methodology Selection
    // ========================================

    function getSelectedMethodology() {
        if (!methodologyData) {
            return "";
        }

        if (
            methodologyData.selectedMethodology === "Other"
        ) {
            return methodologyData.customMethodology.trim();
        }

        return methodologyData.selectedMethodology;
    }

    function selectMethodology(methodology) {
        if (
            !methodologyData ||
            isApproved()
        ) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        analysisRequestId++;
        isAnalyzing = false;

        methodologyData.selectedMethodology = methodology;
        methodologyData.warningAccepted = false;

        if (
            methodology ===
            methodologyData.recommendedMethodology
        ) {
            methodologyData.compatibility = {
                status: "recommended",
                message:
                    "The recommended methodology is selected."
            };

        } else if (methodology === "Other") {
            methodologyData.compatibility = {
                status: "limited",
                message:
                    "This methodology is not fully supported."
            };

        } else {
            methodologyData.compatibility = {
                status: "pending",
                message:
                    "Compatibility analysis is required."
            };
        }

        setText("methodologyApprovalMessage", "");

        saveMethodology();
        renderMethodology();
    }

    function updateCustomMethodology() {
        if (
            !methodologyData ||
            isApproved()
        ) {
            return;
        }

        methodologyData.customMethodology =
            $("customMethodologyInput").value;

        saveMethodology();
        updateReview();
        updateButtons();
    }

    // ========================================
    // Mock Compatibility Analysis
    // Replace with Backend API later
    // ========================================

    async function requestCompatibility(methodology) {
        await delay(900);

        const recommended =
            methodologyData.recommendedMethodology;

        if (
            methodology === "Waterfall" &&
            recommended !== "Waterfall"
        ) {
            return {
                status: "warning",
                message:
                    "Waterfall may be less suitable because " +
                    "the project could require iterative " +
                    "development or changing requirements."
            };
        }

        if (
            methodology === "Agile" &&
            recommended === "Spiral"
        ) {
            return {
                status: "warning",
                message:
                    "Agile may require additional risk management " +
                    "practices to address the project's risks."
            };
        }

        return {
            status: "compatible",
            message:
                methodology +
                " can be used for this project, although " +
                recommended +
                " remains the recommended methodology."
        };
    }

    async function analyzeCompatibility() {
        if (
            !methodologyData ||
            isApproved() ||
            isAnalyzing
        ) {
            return;
        }

        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        const methodology =
            methodologyData.selectedMethodology;

        if (
            !supportedMethodologies.includes(methodology) ||
            methodology ===
                methodologyData.recommendedMethodology
        ) {
            return;
        }

        const requestId = ++analysisRequestId;

        isAnalyzing = true;

        methodologyData.warningAccepted = false;

        methodologyData.compatibility = {
            status: "pending",
            message: "Analyzing compatibility..."
        };

        renderMethodology();

        try {
            const result =
                await requestCompatibility(methodology);

            if (
                requestId !== analysisRequestId ||
                methodologyData.selectedMethodology !== methodology
            ) {
                return;
            }

            if (!dependenciesAreValid()) {
                lockStage();
                return;
            }

            methodologyData.compatibility = result;

        } catch (error) {
            if (requestId !== analysisRequestId) {
                return;
            }

            console.error(error);

            methodologyData.compatibility = {
                status: "error",
                message:
                    "Compatibility analysis failed. Please try again."
            };

        } finally {
            if (requestId === analysisRequestId) {
                isAnalyzing = false;

                saveMethodology();
                renderMethodology();
            }
        }
    }

    function continueDespiteWarning() {
        if (
            !methodologyData ||
            isApproved() ||
            methodologyData.compatibility.status !== "warning"
        ) {
            return;
        }

        methodologyData.warningAccepted = true;

        saveMethodology();
        renderMethodology();
    }

    function goBackToSelection() {
        if (
            !methodologyData ||
            isApproved()
        ) {
            return;
        }

        selectMethodology(
            methodologyData.recommendedMethodology
        );

        $("methodologyOptions").scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    }

    // ========================================
    // Rendering
    // ========================================

    function showMethodologyEditor() {
        show("methodologyGenerationSection", false);
        show("methodologyError", false);
        show("methodologyEditorSection");

        renderMethodology();
    }

    function renderMethodology() {
        if (!methodologyData) {
            return;
        }

        const approved = isApproved();

        setText(
            "recommendedMethodologyName",
            methodologyData.recommendedMethodology
        );

        setText(
            "recommendedMethodologyRationale",
            methodologyData.rationale
        );

        supportedMethodologies.forEach(methodology => {
            const badgeId =
                methodology.toLowerCase() +
                "RecommendedBadge";

            show(
                badgeId,
                methodology ===
                    methodologyData.recommendedMethodology
            );
        });

        document.querySelectorAll(
            'input[name="methodology"]'
        ).forEach(input => {
            input.checked =
                input.value ===
                methodologyData.selectedMethodology;

            input.disabled = approved;
        });

        const customSelected =
            methodologyData.selectedMethodology === "Other";

        show(
            "customMethodologySection",
            customSelected
        );

        $("customMethodologyInput").value =
            methodologyData.customMethodology;

        $("customMethodologyInput").disabled = approved;

        renderCompatibility();
        updateReview();
        updateButtons();
    }

    function renderCompatibility() {
        const compatibility =
            methodologyData.compatibility;

        const approved = isApproved();

        const isAlternative =
            supportedMethodologies.includes(
                methodologyData.selectedMethodology
            ) &&
            methodologyData.selectedMethodology !==
                methodologyData.recommendedMethodology;

        show(
            "methodologyCompatibilitySection",
            isAlternative
        );

        show(
            "analyzeCompatibilityButton",
            !approved &&
            (
                compatibility.status === "pending" ||
                compatibility.status === "error"
            )
        );

        $("analyzeCompatibilityButton").disabled =
            isAnalyzing;

        show(
            "compatibilityLoading",
            isAnalyzing
        );

        show(
            "compatibilityResult",
            compatibility.status === "compatible" ||
            compatibility.status === "error"
        );

        setText(
            "compatibilityTitle",
            compatibility.status === "error"
                ? "Analysis Failed"
                : "Compatibility Analysis"
        );

        setText(
            "compatibilityMessage",
            compatibility.message
        );

        show(
            "compatibilityWarning",
            compatibility.status === "warning"
        );

        setText(
            "compatibilityWarningMessage",
            compatibility.message
        );

        show(
            "continueWithMethodologyButton",
            !approved &&
            !methodologyData.warningAccepted
        );

        show(
            "goBackMethodologyButton",
            !approved
        );

        if (
            compatibility.status === "warning" &&
            methodologyData.warningAccepted
        ) {
            setText(
                "compatibilityWarningMessage",
                compatibility.message +
                " The user has accepted this warning."
            );
        }
    }

    function updateReview() {
        const approved = isApproved();

        const compatibility =
            methodologyData.compatibility;

        const statusLabels = {
            recommended: "Recommended",
            pending: "Pending Analysis",
            compatible: "Compatible",
            warning: methodologyData.warningAccepted
                ? "Warning Accepted"
                : "Review Required",
            limited: "Limited Support",
            error: "Analysis Failed"
        };

        setText(
            "reviewRecommendedMethodology",
            methodologyData.recommendedMethodology
        );

        setText(
            "reviewSelectedMethodology",
            getSelectedMethodology() || "Not selected"
        );

        setText(
            "reviewCompatibility",
            statusLabels[compatibility.status] || "Pending"
        );

        const status = $("methodologyStatus");

        status.textContent = approved
            ? "Approved"
            : "Draft";

        status.classList.toggle(
            "approved",
            approved
        );

        const approval = getApproval();

        setText(
            "methodologyVersionNumber",
            approved && approval
                ? `Version ${approval.version}`
                : "Unapproved Draft"
        );
    }

    function canApprove() {
        if (
            !methodologyData ||
            !getSelectedMethodology() ||
            isGenerating ||
            isAnalyzing
        ) {
            return false;
        }

        const status =
            methodologyData.compatibility.status;

        if (
            status === "recommended" ||
            status === "compatible" ||
            status === "limited"
        ) {
            return true;
        }

        return (
            status === "warning" &&
            methodologyData.warningAccepted
        );
    }

    function updateButtons() {
        const approved = isApproved();

        const button =
            $("approveMethodologyButton");

        button.disabled =
            !approved && !canApprove();

        button.textContent = approved
            ? "Continue to SDLC Plan"
            : "Approve & Continue";

        $("sdlcProgress").classList.toggle(
            "completed",
            approved
        );
    }

    // ========================================
    // Version History
    // ========================================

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
            (maximum, item) =>
                Math.max(maximum, item.version),
            0
        ) + 1;

        const version = {
            version: nextVersion,
            data: clone(methodologyData),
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

    function openVersionHistory() {
        const container =
            $("methodologyVersionsList");

        container.replaceChildren();

        const history =
            [...getVersionHistory()].reverse();

        const approval = getApproval();

        if (history.length === 0) {
            const message =
                document.createElement("p");

            message.textContent =
                "No approved versions yet.";

            container.appendChild(message);
        }

        history.forEach(version => {
            const item =
                document.createElement("div");

            item.className =
                "methodology-version-item";

            const title =
                document.createElement("h3");

            title.textContent =
                `Version ${version.version}`;

            const date =
                document.createElement("p");

            date.textContent =
                "Approved: " +
                new Date(
                    version.approvedAt
                ).toLocaleString("en-US");

            const status =
                document.createElement("p");

            const current =
                approval &&
                approval.version === version.version &&
                isApproved();

            const outdated = !equal(
                version.dependencies,
                dependencySnapshot
            );

            status.textContent = current
                ? "Current Version"
                : "Previous Version";

            if (outdated) {
                status.textContent +=
                    " - Outdated Dependencies";
            }

            const name =
                document.createElement("p");

            name.textContent =
                version.data.selectedMethodology === "Other"
                    ? version.data.customMethodology
                    : version.data.selectedMethodology;

            const button =
                document.createElement("button");

            button.type = "button";
            button.className = "secondary-button";
            button.textContent = "View Version";

            button.addEventListener("click", () => {
                previewVersion(version);
            });

            item.append(
                title,
                date,
                status,
                name,
                button
            );

            container.appendChild(item);
        });

        $("methodologyVersionHistoryDialog").showModal();
    }

    function previewVersion(version) {
        selectedVersion = version;

        setText(
            "methodologyVersionPreviewTitle",
            `Development Methodology - Version ${version.version}`
        );

        const container =
            $("methodologyVersionPreviewContent");

        container.replaceChildren();

        const data = version.data;

        const selected =
            data.selectedMethodology === "Other"
                ? data.customMethodology
                : data.selectedMethodology;

        const fields = [
            [
                "Recommended Methodology",
                data.recommendedMethodology
            ],
            [
                "Selected Methodology",
                selected
            ],
            [
                "Recommendation Rationale",
                data.rationale
            ],
            [
                "Compatibility",
                data.compatibility.message
            ],
            [
                "Warning Accepted",
                data.warningAccepted ? "Yes" : "No"
            ],
            [
                "Approval Date",
                new Date(
                    version.approvedAt
                ).toLocaleString("en-US")
            ]
        ];

        fields.forEach(([label, value]) => {
            const paragraph =
                document.createElement("p");

            const heading =
                document.createElement("strong");

            heading.textContent = label + ": ";

            paragraph.append(
                heading,
                document.createTextNode(value)
            );

            container.appendChild(paragraph);
        });

        const outdated = !equal(
            version.dependencies,
            dependencySnapshot
        );

        $("restoreMethodologyVersionButton").disabled =
            outdated;

        if (outdated) {
            const warning =
                document.createElement("p");

            warning.textContent =
                "This version cannot currently be restored " +
                "because its approved dependencies have changed.";

            container.appendChild(warning);
        }

        $("methodologyVersionHistoryDialog").close();

        $("methodologyVersionPreviewDialog").showModal();
    }

    function restoreVersion() {
        if (!selectedVersion) {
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
            )
        ) {
            return;
        }

        const confirmed = window.confirm(
            "Restore this version as a new approved version? " +
            "All previous versions will be preserved."
        );

        if (!confirmed) {
            return;
        }

        const previousData =
            clone(methodologyData);

        const previousDraft =
            localStorage.getItem(draftKey);

        methodologyData =
            clone(selectedVersion.data);

        if (
            !saveMethodology() ||
            !saveApprovedVersion()
        ) {
            methodologyData = previousData;

            clearTimeout(saveTimer);

            try {
                if (previousDraft === null) {
                    localStorage.removeItem(draftKey);
                } else {
                    localStorage.setItem(
                        draftKey,
                        previousDraft
                    );
                }
            } catch (error) {
                console.error(error);
            }

            setText(
                "methodologySaveStatus",
                "Save failed"
            );

            renderMethodology();
            return;
        }

        $("methodologyVersionPreviewDialog").close();

        selectedVersion = null;

        renderMethodology();

        setText(
            "methodologyApprovalMessage",
            "Version restored successfully as a new approved version."
        );
    }

    // ========================================
    // Approval and Navigation
    // ========================================

    function continueToSDLC() {
        if (
            !dependenciesAreValid() ||
            !isApproved()
        ) {
            return;
        }

        window.location.href = "sdlc.html";
    }

    function approveMethodology() {
        if (!dependenciesAreValid()) {
            lockStage();
            return;
        }

        if (isApproved()) {
            continueToSDLC();
            return;
        }

        if (!canApprove()) {
            return;
        }

        if (!saveMethodology()) {
            return;
        }

        if (!saveApprovedVersion()) {
            setText(
                "methodologyApprovalMessage",
                "Approval failed. Please try again."
            );

            return;
        }

        renderMethodology();
        continueToSDLC();
    }

    // ========================================
    // Event Listeners
    // ========================================

    function initializeEvents() {
        $("generateMethodologyButton")
            .addEventListener(
                "click",
                generateRecommendation
            );

        $("retryMethodologyButton")
            .addEventListener(
                "click",
                generateRecommendation
            );

        document.querySelectorAll(
            'input[name="methodology"]'
        ).forEach(input => {
            input.addEventListener("change", () => {
                selectMethodology(input.value);
            });
        });

        $("customMethodologyInput")
            .addEventListener(
                "input",
                updateCustomMethodology
            );

        $("analyzeCompatibilityButton")
            .addEventListener(
                "click",
                analyzeCompatibility
            );

        $("continueWithMethodologyButton")
            .addEventListener(
                "click",
                continueDespiteWarning
            );

        $("goBackMethodologyButton")
            .addEventListener(
                "click",
                goBackToSelection
            );

        $("approveMethodologyButton")
            .addEventListener(
                "click",
                approveMethodology
            );

        $("methodologyVersionHistoryButton")
            .addEventListener(
                "click",
                openVersionHistory
            );

        $("closeMethodologyHistoryButton")
            .addEventListener("click", () => {
                $("methodologyVersionHistoryDialog").close();
            });

        $("closeMethodologyPreviewButton")
            .addEventListener("click", () => {
                $("methodologyVersionPreviewDialog").close();
            });

        $("restoreMethodologyVersionButton")
            .addEventListener(
                "click",
                restoreVersion
            );
    }

    // ========================================
    // Initialization
    // ========================================

    function initialize() {
        initializeEvents();

        if (!loadProjectInformation()) {
            return;
        }

        if (!loadSavedMethodology()) {
            show("methodologyGenerationSection");
        }
    }

    initialize();

})();
