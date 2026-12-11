let requirements = [];
let editingIndex = null;
let approved = false;

const functionalList = document.getElementById("functionalRequirementsList");
const nonFunctionalList = document.getElementById("nonFunctionalRequirementsList");

const functionalCount = document.getElementById("functionalCount");
const nonFunctionalCount = document.getElementById("nonFunctionalCount");

const approveButton = document.getElementById("approveRequirementsButton");
const regenerateButton = document.getElementById("regenerateRequirementsButton");
const approvalMessage = document.getElementById("approvalMessage");

const addFunctionalButton = document.getElementById("addFunctionalRequirementButton");
const addNonFunctionalButton = document.getElementById("addNonFunctionalRequirementButton");

const requirementDialog = document.getElementById("requirementDialog");
const requirementForm = document.getElementById("requirementForm");
const requirementDialogTitle = document.getElementById("requirementDialogTitle");

const requirementId = document.getElementById("requirementId");
const requirementDescription = document.getElementById("requirementDescription");
const requirementType = document.getElementById("requirementType");
const requirementPriority = document.getElementById("requirementPriority");
const requirementSource = document.getElementById("requirementSource");
const requirementRationale = document.getElementById("requirementRationale");

const cancelRequirementButton = document.getElementById("cancelRequirementButton");

const saveStatus = document.getElementById("saveStatus");
const versionHistoryButton = document.getElementById("versionHistoryButton");


/* 1. Project Storage */

const selectedProject = getStoredData(
    "selectedIntelliSEProject",
    null
);

const activeProject = selectedProject
    ? projects.find(project =>
        String(project.id) === String(selectedProject.id)
    )
    : null;

const projectId = activeProject
    ? String(activeProject.id)
    : null;

const storageKey = projectId
    ? `requirements_${projectId}`
    : null;

const approvedKey = projectId
    ? `approvedRequirements_${projectId}`
    : null;

const versionsKey = projectId
    ? `requirementVersions_${projectId}`
    : null;


/* 2. Escape HTML */

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);

}


/* 3. Approval Message */

function showMessage(message, type = "") {

    approvalMessage.textContent = message;
    approvalMessage.className = "approval-message " + type;

}


/* 4. Create Requirement Card */

function createRequirementCard(requirement, index) {

    return `
        <article class="requirement-card">

            <div class="requirement-card-top">

                <span class="requirement-id">
                    ${escapeHTML(requirement.id)}
                </span>

                <span class="priority-badge ${requirement.priority === "Must" ? "must" : "should"}">
                    ${escapeHTML(requirement.priority)}
                </span>

            </div>

            <p class="requirement-description">
                ${escapeHTML(requirement.description)}
            </p>

            <div class="requirement-card-details">

                <span class="requirement-source">
                    <strong>Source:</strong>
                    ${escapeHTML(requirement.source)}
                </span>

                <span class="requirement-type">
                    ${escapeHTML(requirement.type)}
                </span>

            </div>

            <div class="requirement-rationale">

                <strong>Rationale:</strong>
                ${escapeHTML(requirement.rationale)}

            </div>

            <div class="requirement-card-footer">

                <div class="requirement-actions">

                    <button
                        type="button"
                        class="edit-requirement"
                        data-index="${index}">
                        Edit
                    </button>

                    <button
                        type="button"
                        class="delete-requirement delete-requirement-button"
                        data-index="${index}">
                        Delete
                    </button>

                </div>

            </div>

        </article>
    `;

}


/* 5. Update Project Status */

function updateProjectStatus() {

    if (!activeProject) {
        return;
    }

    let status = "New Project";

    if (approved) {

        status = "Requirements Approved";

    } else if (requirements.length > 0) {

        status = "In Progress";

    }

    activeProject.status = status;

    try {

        localStorage.setItem(
            "selectedIntelliSEProject",
            JSON.stringify(activeProject)
        );

        saveProjects();

    } catch (error) {

        console.error("Unable to save project status.", error);

    }

    if (analysisProjectStatus) {

        analysisProjectStatus.textContent = status;

    }

}


/* 6. Render Requirements */

function renderRequirements() {

    const functionalRequirements = requirements
        .map((requirement, index) => ({ requirement, index }))
        .filter(item => item.requirement.type === "Functional");

    const nonFunctionalRequirements = requirements
        .map((requirement, index) => ({ requirement, index }))
        .filter(item => item.requirement.type === "Non-Functional");


    functionalCount.textContent = functionalRequirements.length;

    nonFunctionalCount.textContent = nonFunctionalRequirements.length;


    functionalList.innerHTML = functionalRequirements.length > 0

        ? functionalRequirements.map(item =>
            createRequirementCard(item.requirement, item.index)
        ).join("")

        : `
            <div class="requirements-empty-state">

                <h4>No Functional Requirements Yet</h4>

                <p>
                    Generated functional requirements
                    will appear here.
                </p>

            </div>
        `;


    nonFunctionalList.innerHTML = nonFunctionalRequirements.length > 0

        ? nonFunctionalRequirements.map(item =>
            createRequirementCard(item.requirement, item.index)
        ).join("")

        : `
            <div class="requirements-empty-state">

                <h4>No Non-Functional Requirements Yet</h4>

                <p>
                    Generated non-functional requirements
                    will appear here.
                </p>

            </div>
        `;


    updateButtons();

}


/* 7. Update Buttons */

function updateButtons() {

    approveButton.disabled =
        requirements.length === 0 || !projectId;

    approveButton.textContent = approved
        ? "Continue to SRS"
        : "Approve & Continue to SRS";

    regenerateButton.disabled = !projectId;

    addFunctionalButton.disabled = !projectId;

    addNonFunctionalButton.disabled = !projectId;

}

/* 8. Generate Requirement ID */

function generateRequirementId(type) {

    const prefix = type === "Functional" ? "FR" : "NFR";

    const numbers = requirements
        .filter(requirement =>
            requirement.id.startsWith(prefix + "-")
        )
        .map(requirement =>
            Number(requirement.id.split("-")[1])
        )
        .filter(number =>
            Number.isInteger(number)
        );

    const nextNumber = numbers.length > 0
        ? Math.max(...numbers) + 1
        : 1;

    return `${prefix}-${String(nextNumber).padStart(3, "0")}`;

}


/* 9. Save Requirements */

function saveRequirements() {

    if (!storageKey) {

        saveStatus.textContent = "Project ID is missing";
        saveStatus.className = "save-status error";

        return false;

    }

    try {

        localStorage.setItem(
            storageKey,
            JSON.stringify(requirements)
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


/* 10. Load Requirements */

function loadRequirements() {

    if (!storageKey) {
        return;
    }

    try {

        const savedRequirements = localStorage.getItem(storageKey);

        if (savedRequirements) {

            const data = JSON.parse(savedRequirements);

            if (Array.isArray(data)) {

                requirements = normalizeRequirements(data);

            }

        }

        const savedApproval = localStorage.getItem(approvedKey);

        approved = savedApproval !== null &&
            savedApproval === JSON.stringify(requirements);

    } catch (error) {

        console.error("Unable to load requirements.", error);

    }

}


/* 11. Handle Requirement Changes */

function requirementsChanged() {

    approved = false;

    showMessage("");

    renderRequirements();

    if (saveRequirements()) {

        try {

            localStorage.removeItem(approvedKey);

            updateProjectStatus();

        } catch (error) {

            showMessage(
                "Unable to update approval status.",
                "error"
            );

            console.error(error);

        }

    }

}


/* 12. Add Requirement */

function addRequirement(type) {

    if (!projectId) {
        return;
    }

    editingIndex = null;

    requirementForm.reset();

    requirementDialogTitle.textContent = "Add Requirement";

    requirementId.value = "";

    requirementType.value = type;

    requirementPriority.value = "Must";

    requirementSource.value = "User";

    requirementDialog.showModal();

}


/* 13. Edit Requirement */

function editRequirement(index) {

    const requirement = requirements[index];

    if (!requirement || !projectId) {
        return;
    }

    editingIndex = index;

    requirementDialogTitle.textContent = "Edit Requirement";

    requirementId.value = requirement.id;

    requirementDescription.value = requirement.description;

    requirementType.value = requirement.type;

    requirementPriority.value = requirement.priority;

    requirementSource.value = requirement.source;

    requirementRationale.value = requirement.rationale;

    requirementDialog.showModal();

}


/* 14. Delete Requirement */

function deleteRequirement(index) {

    if (!requirements[index] || !projectId) {
        return;
    }

    const confirmed = confirm(
        "Are you sure you want to delete this requirement?"
    );

    if (!confirmed) {
        return;
    }

    requirements.splice(index, 1);

    requirementsChanged();

}


/* 15. Save Requirement Form */

requirementForm.addEventListener("submit", function(event) {

    event.preventDefault();

    if (!projectId) {
        return;
    }

    const description = requirementDescription.value.trim();

    const type = requirementType.value;

    const priority = requirementPriority.value;

    const source = requirementSource.value.trim();

    const rationale = requirementRationale.value.trim();


    if (!description || !source || !rationale) {

        alert("Please complete all requirement fields.");

        return;

    }

    if (
        !["Functional", "Non-Functional"].includes(type) ||
        !["Must", "Should"].includes(priority)
    ) {

        alert("Please select a valid type and priority.");

        return;

    }


    let id;

    if (
        editingIndex !== null &&
        requirements[editingIndex] &&
        requirements[editingIndex].type === type
    ) {

        id = requirements[editingIndex].id;

    } else {

        id = generateRequirementId(type);

    }


    const requirement = {

        id: id,
        type: type,
        description: description,
        priority: priority,
        source: source,
        rationale: rationale

    };


    if (editingIndex === null) {

        requirements.push(requirement);

    } else {

        requirements[editingIndex] = requirement;

    }


    requirementDialog.close();

    editingIndex = null;

    requirementsChanged();

});


/* 16. Add Requirement Buttons */

addFunctionalButton.addEventListener("click", function() {

    addRequirement("Functional");

});


addNonFunctionalButton.addEventListener("click", function() {

    addRequirement("Non-Functional");

});


/* 17. Cancel Requirement */

cancelRequirementButton.addEventListener("click", function() {

    requirementDialog.close();

    editingIndex = null;

});


/* 18. Edit and Delete Events */

document.addEventListener("click", function(event) {

    const deleteButton = event.target.closest(".delete-requirement");

    const editButton = event.target.closest(".edit-requirement");


    if (deleteButton) {

        deleteRequirement(
            Number(deleteButton.dataset.index)
        );

    }


    if (editButton) {

        editRequirement(
            Number(editButton.dataset.index)
        );

    }

});


/* 19. Save Version */

function saveVersion() {

    const versions = getStoredData(versionsKey, []);

    versions.push({

        version: versions.length + 1,

        date: new Date().toISOString(),

        requirements: JSON.parse(
            JSON.stringify(requirements)
        )

    });

    localStorage.setItem(
        versionsKey,
        JSON.stringify(versions)
    );

}


/* 20. Version History */

versionHistoryButton.addEventListener("click", function() {

    if (!versionsKey) {

        alert("Project ID is missing.");

        return;

    }

    try {

        const versions = getStoredData(versionsKey, []);

        if (versions.length === 0) {

            alert("No approved versions yet.");

            return;

        }

        const history = versions.map(version =>

            `Version ${version.version}\n` +
            `Date: ${new Date(version.date).toLocaleString()}\n` +
            `Requirements: ${version.requirements.length}`

        ).join("\n\n");

        alert(history);

    } catch (error) {

        alert("Unable to load version history.");

        console.error(error);

    }

});


/* 21. Approve Requirements */
/* 21. Approve Requirements */

approveButton.addEventListener("click", function() {

    if (requirements.length === 0) {

        showMessage(
            "There are no requirements to approve.",
            "error"
        );

        return;

    }

    if (!projectId) {

        showMessage(
            "Project ID is missing.",
            "error"
        );

        return;

    }

    if (
        approved &&
        localStorage.getItem(approvedKey) ===
            JSON.stringify(requirements) &&
        localStorage.getItem(storageKey) ===
            JSON.stringify(requirements)
    ) {

        window.location.href = "./srs.html";

        return;

    }

    const confirmed = confirm(
        "Are you sure you want to approve the requirements?"
    );

    if (!confirmed) {
        return;
    }

    if (!saveRequirements()) {

        showMessage(
            "Please save your requirements before approval.",
            "error"
        );

        return;

    }

    try {

        saveVersion();

        localStorage.setItem(
            approvedKey,
            JSON.stringify(requirements)
        );

        approved = true;

        updateButtons();

        updateProjectStatus();

        showMessage(
            "Requirements approved successfully!",
            "success"
        );

        window.location.href = "./srs.html";

    } catch (error) {

        showMessage(
            "Unable to approve requirements.",
            "error"
        );

        console.error(error);

    }

});


/* 22. Re-analyze Requirements */

regenerateButton.addEventListener("click", function() {

    showMessage(
        "AI integration is not connected yet."
    );

});


/* 23. Validate Generated Requirements */

function normalizeRequirements(data) {

    const usedIds = new Set();

    return data

        .filter(requirement =>

            requirement &&

            ["Functional", "Non-Functional"].includes(
                requirement.type
            ) &&

            ["Must", "Should"].includes(
                requirement.priority
            ) &&

            ["id", "description", "source", "rationale"].every(field =>

                typeof requirement[field] === "string" &&

                requirement[field].trim() !== ""

            )

        )

        .map(requirement => ({

            id: requirement.id.trim(),

            type: requirement.type,

            description: requirement.description.trim(),

            priority: requirement.priority,

            source: requirement.source.trim(),

            rationale: requirement.rationale.trim()

        }))

        .filter(requirement => {

            if (usedIds.has(requirement.id)) {
                return false;
            }

            usedIds.add(requirement.id);

            return true;

        });

}


/* 24. Display Generated Requirements */

function displayGeneratedRequirements(generatedRequirements) {

    if (!projectId) {
        return;
    }

    if (!Array.isArray(generatedRequirements)) {

        showMessage(
            "Invalid requirements data.",
            "error"
        );

        return;

    }

    const validRequirements = normalizeRequirements(
        generatedRequirements
    );

    if (validRequirements.length === 0) {

        showMessage(
            "No valid requirements were received.",
            "error"
        );

        return;

    }

    requirements = validRequirements;

    requirementsChanged();

}


window.displayGeneratedRequirements = displayGeneratedRequirements;


/* 25. Initialize Page */

loadRequirements();

renderRequirements();

if (!activeProject) {

    showMessage(
        "Please select a valid project from the dashboard.",
        "error"
    );

} else {

    if (requirements.length > 0) {

        updateProjectStatus();

        saveStatus.textContent = "All changes saved";
        saveStatus.className = "save-status";

    }

    if (approved) {

        showMessage(
            "Requirements approved. You can continue to SRS.",
            "success"
        );

    }

}

updateButtons();