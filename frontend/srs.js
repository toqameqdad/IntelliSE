
(function () {

    let approvedRequirements = [];
    let srsContent = "";
    let srsApproved = false;
    let versions = [];
    let selectedVersion = null;
    let generating = false;
    let requirementsSnapshot = "";

    const getElement = id => document.getElementById(id);

    const projectName = getElement("srsProjectName");
    const projectDescription = getElement("srsProjectDescription");
    const requirementsStatus = getElement("srsRequirementsStatus");

    const functionalCount = getElement("srsFunctionalCount");
    const nonFunctionalCount = getElement("srsNonFunctionalCount");

    const lockedSection = getElement("srsLockedSection");
    const generationSection = getElement("srsGenerationSection");
    const documentSection = getElement("srsDocumentSection");

    const loadingSection = getElement("srsLoading");
    const errorSection = getElement("srsError");
    const errorMessage = getElement("srsErrorMessage");

    const generateButton = getElement("generateSrsButton");
    const regenerateButton = getElement("regenerateSrsButton");
    const retryButton = getElement("retrySrsButton");
    const approveButton = getElement("approveSrsButton");

    const editor = getElement("srsEditor");
    const documentStatus = getElement("srsDocumentStatus");
    const versionNumber = getElement("srsVersionNumber");
    const saveStatus = getElement("srsSaveStatus");
    const wordCount = getElement("srsWordCount");
    const editorMode = getElement("srsEditorMode");
    const approvalMessage = getElement("srsApprovalMessage");

    const exportPdfButton = getElement("exportSrsPdfButton");
    const exportDocxButton = getElement("exportSrsDocxButton");

    const historyButton = getElement("srsVersionHistoryButton");
    const historyDialog = getElement("srsVersionHistoryDialog");
    const versionsList = getElement("srsVersionsList");

    const previewDialog = getElement("srsVersionPreviewDialog");
    const previewTitle = getElement("srsVersionPreviewTitle");
    const previewContent = getElement("srsVersionPreviewContent");
    const restoreButton = getElement("restoreSrsVersionButton");

    const regenerateDialog = getElement("srsRegenerateDialog");


    /* 1. Project Storage */

    const storedProject = getStoredData(
        "selectedIntelliSEProject",
        null
    );

    const selectedProject = storedProject
        ? projects.find(project =>
            String(project.id) === String(storedProject.id)
        )
        : null;

    const projectId = selectedProject
        ? String(selectedProject.id)
        : null;

    const requirementsKey = `approvedRequirements_${projectId}`;
    const currentRequirementsKey = `requirements_${projectId}`;
    const draftKey = `srsDraft_${projectId}`;
    const approvedKey = `approvedSrs_${projectId}`;
    const versionsKey = `srsVersions_${projectId}`;


    /* 2. Messages */

    function showMessage(message, type = "") {

        approvalMessage.textContent = message;
        approvalMessage.className = "approval-message " + type;

    }

    function showError(message) {

        errorMessage.textContent = message;
        errorSection.hidden = false;

    }


    /* 3. Check Requirements Approval */

    function checkRequirementsApproval() {

        if (!projectId) {
            return false;
        }

        const savedRequirements = getStoredData(
            requirementsKey,
            []
        );

        const currentRequirements = getStoredData(
            currentRequirementsKey,
            []
        );

        if (
            !Array.isArray(savedRequirements) ||
            savedRequirements.length === 0 ||
            JSON.stringify(savedRequirements) !==
            JSON.stringify(currentRequirements)
        ) {
            return false;
        }

        approvedRequirements = savedRequirements;

        requirementsSnapshot = JSON.stringify(
            approvedRequirements
        );

        return true;

    }


    /* 4. Load Project Information */

    function loadProjectInformation() {

        if (!currentUserEmail) {

            window.location.href = "./login.html";
            return false;

        }

        if (!selectedProject) {

            window.location.href = "./dashboard.html";
            return false;

        }

        projectName.textContent =
            selectedProject.projectName || "Untitled Project";

        projectDescription.textContent =
            selectedProject.projectDescription ||
            "No description available.";

        if (!checkRequirementsApproval()) {

            requirementsStatus.textContent =
                "Requirements Not Approved";

            lockedSection.hidden = false;
            generationSection.hidden = true;
            documentSection.hidden = true;

            return false;

        }

        requirementsStatus.textContent =
            "Requirements Approved";

        requirementsStatus.classList.add("approved");

        functionalCount.textContent = approvedRequirements
            .filter(requirement =>
                requirement.type === "Functional"
            ).length;

        nonFunctionalCount.textContent = approvedRequirements
            .filter(requirement =>
                requirement.type === "Non-Functional"
            ).length;

        lockedSection.hidden = true;
        generationSection.hidden = false;
        generateButton.disabled = false;

        return true;

    }


    /* 5. Check Current Requirements */

    function requirementsAreCurrent() {

        const approved = getStoredData(
            requirementsKey,
            []
        );

        const current = getStoredData(
            currentRequirementsKey,
            []
        );

        return requirementsSnapshot !== "" &&
            JSON.stringify(approved) === requirementsSnapshot &&
            JSON.stringify(current) === requirementsSnapshot;

    }


    /* 6. Update Project Status */

    function updateProjectStatus(status) {

        if (!selectedProject) {
            return;
        }

        try {

            selectedProject.status = status;

            saveProjects();

            localStorage.setItem(
                "selectedIntelliSEProject",
                JSON.stringify(selectedProject)
            );

        } catch (error) {

            console.error(
                "Unable to update project status.",
                error
            );

        }

    }


    /* 7. Update Word Count */

    function updateWordCount() {

        const content = editor.value.trim();

        const count = content
            ? content.split(/\s+/).length
            : 0;

        wordCount.textContent = `${count} words`;

    }


    /* 8. Update Document Status */

    function updateDocumentStatus() {

        documentStatus.textContent = srsApproved
            ? "Approved"
            : "Draft";

        documentStatus.classList.toggle(
            "approved",
            srsApproved
        );

        const approvedDocument = getStoredData(
            approvedKey,
            null
        );

        versionNumber.textContent = srsApproved
            ? `Version ${approvedDocument?.version || 1}`
            : "Unapproved Draft";

        editorMode.textContent = srsApproved
            ? "Read Only"
            : "Editable";

        editor.readOnly = srsApproved;

        approveButton.disabled =
            generating || !editor.value.trim();

        approveButton.textContent = srsApproved
            ? "Continue to Context Diagram"
            : "Approve & Continue to Context Diagram";

        regenerateButton.disabled = generating;

        exportPdfButton.disabled =
            generating || !srsApproved;

        exportDocxButton.disabled =
            generating || !srsApproved;

    }


    /* 9. Save Draft */

    function saveDraft() {

        if (!projectId || !requirementsAreCurrent()) {

            saveStatus.textContent =
                "Requirements approval is no longer valid.";

            saveStatus.className = "save-status error";

            return false;

        }

        try {

            localStorage.setItem(
                draftKey,
                JSON.stringify({

                    content: srsContent,

                    requirements: requirementsSnapshot,

                    projectName: selectedProject.projectName,

                    projectDescription:
                        selectedProject.projectDescription,

                    updatedAt: new Date().toISOString()

                })
            );

            saveStatus.textContent = "All changes saved";
            saveStatus.className = "save-status";

            return true;

        } catch (error) {

            saveStatus.textContent = "Unable to save changes";
            saveStatus.className = "save-status error";

            console.error(error);

            return false;

        }

    }


    /* 10. Display Document */

    function displayDocument() {

        generationSection.hidden = true;
        loadingSection.hidden = true;
        errorSection.hidden = true;
        documentSection.hidden = false;

        editor.disabled = false;
        editor.value = srsContent;

        updateWordCount();
        updateDocumentStatus();

    }


    /* 11. Load Saved Document */

    function loadSavedDocument() {

        const savedVersions = getStoredData(
            versionsKey,
            []
        );

        versions = Array.isArray(savedVersions)
            ? savedVersions
            : [];

        const draft = getStoredData(
            draftKey,
            null
        );

        const approvedDocument = getStoredData(
            approvedKey,
            null
        );

        if (
            !draft ||
            typeof draft.content !== "string" ||
            draft.requirements !== requirementsSnapshot
        ) {
            return;
        }

        srsContent = draft.content;

        srsApproved = Boolean(

            approvedDocument &&
            approvedDocument.content === srsContent &&
            approvedDocument.requirements === requirementsSnapshot

        );

        displayDocument();

        saveStatus.textContent = "All changes saved";

        if (
            srsContent.includes("DEMONSTRATION DRAFT") &&
            (
                srsContent.includes("\nundefined\n") ||
                srsContent.includes("for undefined.")
            )
        ) {

            showMessage(
                "Please regenerate the test document."
            );

        }

    }


    /* 12. Format Approved Requirements */

    function formatRequirements(type) {

        const items = approvedRequirements.filter(
            requirement => requirement.type === type
        );

        if (items.length === 0) {

            return "No approved requirements in this category.";

        }

        return items.map(requirement =>

            `${requirement.id}: ${requirement.description}\n` +
            `Priority: ${requirement.priority}\n` +
            `Source: ${requirement.source}\n` +
            `Rationale: ${requirement.rationale}`

        ).join("\n\n");

    }


    /* 13. Temporary Test Document */

    function createMockSrs() {

        return `SOFTWARE REQUIREMENTS SPECIFICATION

${selectedProject.projectName}

DEMONSTRATION DRAFT
This is temporary frontend test content, not a Gemini-generated document.

1. INTRODUCTION

1.1 Purpose

This document describes the approved software requirements for ${selectedProject.projectName}.

1.2 Project Scope

${selectedProject.projectDescription}

1.3 Document Overview

This document presents the project description, functional requirements, non-functional requirements, and other system specifications.

2. OVERALL DESCRIPTION

2.1 Product Perspective

${selectedProject.projectDescription}

2.2 User Classes and Characteristics

To be generated by the AI service.

2.3 Operating Environment

To be generated by the AI service.

2.4 Design and Implementation Constraints

To be generated by the AI service.

2.5 Assumptions and Dependencies

To be generated by the AI service.

3. FUNCTIONAL REQUIREMENTS

${formatRequirements("Functional")}

4. NON-FUNCTIONAL REQUIREMENTS

${formatRequirements("Non-Functional")}

5. EXTERNAL INTERFACE REQUIREMENTS

To be generated by the AI service.

6. OTHER REQUIREMENTS

To be generated by the AI service.

END OF DOCUMENT`;

    }


    /* 14. Request SRS Generation */

    async function requestSrsGeneration() {

        // Temporary frontend test.
        // Replace with the backend API when ready.

        await new Promise(resolve =>
            setTimeout(resolve, 1200)
        );

        return createMockSrs();

    }


    /* 15. Generate SRS */

    async function generateSrs() {

        if (generating) {
            return;
        }

        if (!requirementsAreCurrent()) {

            showError(
                "Please approve the current requirements first."
            );

            return;

        }

        generating = true;

        generateButton.disabled = true;

        generationSection.hidden = true;
        documentSection.hidden = true;
        errorSection.hidden = true;
        loadingSection.hidden = false;

        showMessage("");

        try {

            const generatedContent =
                await requestSrsGeneration();

            if (!requirementsAreCurrent()) {

                throw new Error(
                    "The approved requirements have changed."
                );

            }

            if (
                typeof generatedContent !== "string" ||
                !generatedContent.trim()
            ) {

                throw new Error(
                    "No valid SRS document was received."
                );

            }

            localStorage.removeItem(approvedKey);

            srsContent = generatedContent;
            srsApproved = false;
            generating = false;

            displayDocument();

            if (saveDraft()) {

                updateProjectStatus("SRS Draft");

                showMessage(
                    "Demo document generated successfully.",
                    "success"
                );

            }

        } catch (error) {

            loadingSection.hidden = true;
            generating = false;

            if (srsContent.trim()) {

                displayDocument();

            } else {

                generationSection.hidden = false;

            }

            showError(error.message);

            console.error(error);

        } finally {

            generating = false;
            generateButton.disabled = false;

        }

    }


    /* 16. Generation Events */

    generateButton.addEventListener(
        "click",
        generateSrs
    );

    retryButton.addEventListener(
        "click",
        generateSrs
    );


    /* 17. Editor Autosave */

    editor.addEventListener("input", function () {

        if (srsApproved) {
            return;
        }

        srsContent = editor.value;

        updateWordCount();
        updateDocumentStatus();

        showMessage("");

        saveDraft();

    });


    /* 18. Regenerate Document */

    regenerateButton.addEventListener("click", function () {

        regenerateDialog.showModal();

    });

    getElement("cancelSrsRegenerationButton")
        .addEventListener("click", function () {

            regenerateDialog.close();

        });

    getElement("confirmSrsRegenerationButton")
        .addEventListener("click", function () {

            regenerateDialog.close();

            generateSrs();

        });


    /* 19. Save Approved Version */

    function saveVersion() {

        const version = {

            version: versions.length > 0
                ? versions[versions.length - 1].version + 1
                : 1,

            date: new Date().toISOString(),

            content: srsContent,

            requirements: requirementsSnapshot

        };

        const updatedVersions = [...versions, version];

        localStorage.setItem(
            versionsKey,
            JSON.stringify(updatedVersions)
        );

        versions = updatedVersions;

        return version;

    }


    /* 20. Approve Document and Continue */

    function continueToDiagrams() {

        if (!requirementsAreCurrent()) {

            showMessage(
                "Please approve the current requirements first.",
                "error"
            );

            return;

        }

        const approvedDocument = getStoredData(
            approvedKey,
            null
        );

        const draft = getStoredData(
            draftKey,
            null
        );

        if (
            !approvedDocument ||
            !draft ||
            approvedDocument.content !== draft.content ||
            approvedDocument.content !== srsContent ||
            approvedDocument.requirements !== requirementsSnapshot ||
            draft.requirements !== requirementsSnapshot
        ) {

            showMessage(
                "Please approve the current SRS document first.",
                "error"
            );

            return;

        }

        window.location.href = "./diagrams.html";

    }


    function approveDocument() {

        if (generating) {
            return;
        }

        if (!requirementsAreCurrent()) {

            showMessage(
                "Please approve the current requirements first.",
                "error"
            );

            return;

        }

        if (srsApproved) {

            continueToDiagrams();

            return;

        }

        if (!editor.value.trim()) {

            showMessage(
                "The SRS document cannot be empty.",
                "error"
            );

            return;

        }

        srsContent = editor.value;

        if (!saveDraft()) {

            showMessage(
                "Please save the document before approval.",
                "error"
            );

            return;

        }

        approveButton.disabled = true;

        try {

            const version = saveVersion();

            localStorage.setItem(
                approvedKey,
                JSON.stringify(version)
            );

            srsApproved = true;

            updateDocumentStatus();

            updateProjectStatus("SRS Approved");

            continueToDiagrams();

        } catch (error) {

            showMessage(
                "Unable to approve the document.",
                "error"
            );

            console.error(error);

        } finally {

            updateDocumentStatus();

        }

    }


    approveButton.addEventListener("click", function (event) {

        event.preventDefault();

        approveDocument();

    });


    /* 21. Version History */

    function renderVersions() {

        versionsList.replaceChildren();

        if (versions.length === 0) {

            const emptyState = document.createElement("div");

            emptyState.className = "srs-empty-state";

            const title = document.createElement("h4");

            title.textContent = "No Approved Versions Yet";

            const description = document.createElement("p");

            description.textContent =
                "Approved SRS versions will appear here.";

            emptyState.append(title, description);

            versionsList.appendChild(emptyState);

            return;

        }

        [...versions].reverse().forEach(version => {

            const card = document.createElement("article");

            card.className = "srs-version-card";

            const information = document.createElement("div");

            const title = document.createElement("h3");

            title.textContent = `Version ${version.version}`;

            const date = document.createElement("p");

            date.textContent =
                new Date(version.date).toLocaleString();

            const button = document.createElement("button");

            button.type = "button";
            button.className = "secondary-button";
            button.textContent = "View Version";

            button.addEventListener("click", function () {

                previewVersion(version);

            });

            information.append(title, date);

            card.append(information, button);

            versionsList.appendChild(card);

        });

    }

    historyButton.addEventListener("click", function () {

        renderVersions();

        historyDialog.showModal();

    });

    getElement("closeSrsHistoryButton")
        .addEventListener("click", function () {

            historyDialog.close();

        });


    /* 22. Preview Version */

    function previewVersion(version) {

        selectedVersion = version;

        previewTitle.textContent =
            `SRS Version ${version.version}`;

        previewContent.textContent = version.content;

        restoreButton.disabled =
            version.requirements !== requirementsSnapshot;

        historyDialog.close();

        previewDialog.showModal();

    }

    getElement("closeSrsPreviewButton")
        .addEventListener("click", function () {

            previewDialog.close();

        });


    /* 23. Restore Previous Version */

    restoreButton.addEventListener("click", function () {

        if (
            !selectedVersion ||
            !requirementsAreCurrent() ||
            selectedVersion.requirements !== requirementsSnapshot
        ) {
            return;
        }

        const confirmed = confirm(
            "Restore this version as a new draft?"
        );

        if (!confirmed) {
            return;
        }

        try {

            localStorage.removeItem(approvedKey);

            srsContent = selectedVersion.content;
            srsApproved = false;

            previewDialog.close();

            displayDocument();

            if (saveDraft()) {

                updateProjectStatus("SRS Draft");

                showMessage(
                    "Version restored as a draft.",
                    "success"
                );

            }

        } catch (error) {

            showMessage(
                "Unable to restore the version.",
                "error"
            );

            console.error(error);

        }

    });


    /* 24. Export PDF */

    exportPdfButton.addEventListener("click", function () {

        if (!srsApproved || !requirementsAreCurrent()) {
            return;
        }

        const printWindow = window.open("", "_blank");

        if (!printWindow) {

            showMessage(
                "Please allow pop-ups to export the document.",
                "error"
            );

            return;

        }

        printWindow.document.title =
            `${selectedProject.projectName} - SRS`;

        const style =
            printWindow.document.createElement("style");

        style.textContent = `

            body {
                font-family: Arial, sans-serif;
                color: #222;
                padding: 30px;
                font-size: 12pt;
                line-height: 1.7;
            }

            pre {
                white-space: pre-wrap;
                overflow-wrap: anywhere;
                font-family: inherit;
            }

            @page {
                size: A4;
                margin: 20mm;
            }

        `;

        const content =
            printWindow.document.createElement("pre");

        content.textContent = srsContent;

        printWindow.document.head.appendChild(style);

        printWindow.document.body.appendChild(content);

        printWindow.focus();

        printWindow.print();

    });


    /* 25. Export DOCX */

    exportDocxButton.addEventListener("click", function () {

        if (!srsApproved || !requirementsAreCurrent()) {
            return;
        }

        showMessage(
            "DOCX export will be available after integration."
        );

    });


    /* 26. Initialize Page */

    if (loadProjectInformation()) {

        loadSavedDocument();

    }

})();
