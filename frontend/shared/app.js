
/* 1. Global Variables */

const navbar = document.querySelector(".navbar");
const navLinks = document.querySelectorAll(".nav-links a");



const createProjectButton = document.getElementById("createProjectButton");
const emptyCreateButton = document.getElementById("emptyCreateButton");
const cancelProjectButton = document.getElementById("cancelProjectButton");

const createProjectForm = document.getElementById("createProjectForm");

const projectNameInput = document.getElementById("projectName");
const projectDescriptionInput = document.getElementById("projectDescription");

const projectsList = document.getElementById("projectsList");
const projectCount = document.getElementById("projectCount");

const formErrorMessage = document.getElementById("formErrorMessage");

const analysisProjectName = document.getElementById("analysisProjectName");
const analysisProjectDescription = document.getElementById("analysisProjectDescription");
const analysisProjectStatus = document.getElementById("analysisProjectStatus");
const analysisProjectDate = document.getElementById("analysisProjectDate");

const startAnalysisButton = document.getElementById("startAnalysisButton");


/* 2. Storage Functions */

function getStoredData(key, defaultValue) {
    try {
        const data = JSON.parse(localStorage.getItem(key));
        return data || defaultValue;
    } catch (error) {
        return defaultValue;
    }
}

function saveProjects() {
    localStorage.setItem(
        "intelliSEProjects",
        JSON.stringify(allProjects)
    );
}

function areStoredValuesEqual(first, second) {
    return JSON.stringify(first) === JSON.stringify(second);
}


/* 3. Smooth Navigation */

function handleSmoothNavigation(element) {
    if (!element) return;

    element.addEventListener("click", function(event) {
        const targetId = element.getAttribute("href");

        if (targetId && targetId.startsWith("#")) {
            const targetSection = document.querySelector(targetId);

            if (targetSection) {
                event.preventDefault();

                targetSection.scrollIntoView({
                    behavior: "smooth"
                });
            }
        }
    });
}

navLinks.forEach(handleSmoothNavigation);


/* 4. Navbar Scroll Effect */

window.addEventListener("scroll", function() {
    if (navbar && window.scrollY > 50) {
        navbar.style.transition = "all 0.3s ease";
    }
});


/* 5. Active Navigation */

navLinks.forEach(function(link) {
    link.addEventListener("click", function() {
        navLinks.forEach(function(item) {
            item.classList.remove("active");
        });

        link.classList.add("active");
    });
});

const sections = document.querySelectorAll("main section");

window.addEventListener("scroll", function() {
    let currentSection = "";

    sections.forEach(function(section) {
        const sectionTop = section.offsetTop;

        if (window.scrollY >= sectionTop - 150) {
            currentSection = section.getAttribute("id");
        }
    });

    navLinks.forEach(function(link) {
        link.classList.remove("active");

        if (
            currentSection &&
            link.getAttribute("href") === "#" + currentSection
        ) {
            link.classList.add("active");
        }
    });
});


/* 6. Welcome Message */

console.log("Welcome to IntelliSE!");
console.log("IntelliSE Frontend is running successfully.");


/* 7. Current User */

const currentUser = window.IntelliSE?.currentUser || null;

const currentUserEmail = currentUser && currentUser.email
    ? currentUser.email.toLowerCase()
    : "";


/* 9. Protect Project Pages */

const isWorkflowPage = window.IntelliSERoutes.isWorkflowPage(window.location.pathname);
const isWorkspacePage = window.IntelliSERoutes.isWorkspacePage(window.location.pathname);
const isProjectContextPage = isWorkflowPage || isWorkspacePage;

// api-client.js validates the HttpOnly cookie against /api/auth/me.


/* Logout is handled by the shared authentication service. */


/* 11. Get Saved Projects */

const projectsStorageKey = "intelliSEProjects";

let allProjects = getStoredData(projectsStorageKey, []);

let projects = [];

let projectsChanged = false;

allProjects.forEach(function(project) {
    if (!project.id) {
        project.id = Date.now().toString() +
            Math.random().toString(36).substring(2, 7);

        projectsChanged = true;
    }

    if (!project.ownerEmail && currentUserEmail) {
        project.ownerEmail = currentUserEmail;
        projectsChanged = true;
    }
});

if (projectsChanged) {
    saveProjects();
}

if (currentUserEmail) {
    // Server-owned projects are loaded below. Browser storage is not an
    // authoritative source for project ownership or existence.
}

function mapProject(project) {
    return {
        id: project.id,
        projectName: project.name,
        projectDescription: project.description,
        createdAt: project.createdAtUtc,
        status: project.workflowState || "RequirementsDraft",
        workflowState: project.workflowState || "RequirementsDraft"
    };
}

function projectPageUrl(page, projectId) {
    if (typeof window.IntelliSERoutes?.projectUrl !== "function") {
        throw new TypeError("Project navigation is unavailable because route validation did not load.");
    }
    return window.IntelliSERoutes.projectUrl(page, projectId);
}

function loadProjectFromApi(projectId) {
    if (typeof window.IntelliSERoutes.loadProject === "function") {
        return window.IntelliSERoutes.loadProject(projectId);
    }
    const id = String(projectId ?? "");
    if (!/^\d+$/.test(id) || Number(id) < 1) throw new TypeError("A valid project ID is required.");
    return window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(id)}`);
}

function showProjectLoadError(error) {
    const status = Number(error?.status) || 0;
    let detail = error?.message || "Unexpected response from the server.";
    if (status === 401) detail = "Your session has expired. Sign in again to load your projects.";
    else if (status === 403) detail = "Your account is not permitted to load these projects.";
    else if (status) detail = `The API returned HTTP ${status}. ${detail}`;
    if (projectsList) projectsList.innerHTML = `<p role="alert">Unable to load projects. ${detail}</p>`;
    if (projectCount) projectCount.textContent = "Unavailable";
    ["metricProjects", "metricCompleted", "metricProgress"].forEach(id => {
        const metric = document.getElementById(id);
        if (metric) metric.textContent = "—";
    });
    const next = document.getElementById("journeyNextStep");
    if (next) next.textContent = "Unable to load your projects. Refresh to try again.";
}

// The API owns project records. localStorage retains only the current selection
// and legacy UI preferences; it is never used to authorize or load project data.
async function refreshOwnedProjects() {
    if (!window.IntelliSEApi) return;
    let rows;
    try {
        rows = await window.IntelliSEApi.request("/api/projects");
    } catch (error) {
        console.error("Unable to load owned projects.", error);
        showProjectLoadError(error);
        return;
    }
    if (!Array.isArray(rows)) {
        const error = new Error("The projects endpoint returned an unexpected response format.");
        console.error(error);
        showProjectLoadError(error);
        return;
    }

    projects = rows.map(mapProject);
    allProjects = projects.slice();
    try {
        displayProjects();
    } catch (error) {
        console.error("Projects loaded, but dashboard rendering failed.", error);
        showProjectLoadError(new Error("Projects were received, but the Dashboard could not render them."));
    }
}

// A workflow URL carries the selected ID so refreshes and copied links can
// restore the same project. The authenticated API verifies ownership each time.
const projectContextReady = (async () => {
    window.IntelliSEProjectContextError = null;
    if (!isProjectContextPage) return null;
    const authenticatedUser = await window.IntelliSEReady;
    if (!authenticatedUser) {
        window.IntelliSEProjectContextError = window.IntelliSEAuthError || { status: 401, code: "unauthorized" };
        return null;
    }
    const requestedId = new URLSearchParams(location.search).get("projectId");
    const storedSelection = getStoredData("selectedIntelliSEProject", null);
    const projectId = requestedId || storedSelection?.id;
    if (!/^\d+$/.test(String(projectId || "")) || Number(projectId) < 1) {
        window.IntelliSEProjectContextError = { status: 0, code: "missing-project", message: "Open Architecture Design from one of your projects so its project ID is included." };
        return null;
    }

    try {
        const response = await window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(projectId)}`, { timeoutMs: 12_000 });
        const project = mapProject(response);
        projects = [project];
        allProjects = [project];
        localStorage.setItem("selectedIntelliSEProject", JSON.stringify(project));
        return project;
    } catch (error) {
        window.IntelliSEProjectContextError = error;
        console.warn("Unable to resolve the requested project context.", error);
        return null;
    }
})();
window.IntelliSEProjectContextReady = projectContextReady;


/* 12. Project Completion Validation */

function isProjectCompleted(projectId) {
    if (!projectId) return false;

    const id = String(projectId);

    const requirements = getStoredData(
        `requirements_${id}`,
        null
    );

    const approvedRequirements = getStoredData(
        `approvedRequirements_${id}`,
        null
    );

    if (
        !Array.isArray(requirements) ||
        requirements.length === 0 ||
        !areStoredValuesEqual(
            requirements,
            approvedRequirements
        )
    ) {
        return false;
    }

    const srsDraft = getStoredData(
        `srsDraft_${id}`,
        null
    );

    const approvedSrs = getStoredData(
        `approvedSrs_${id}`,
        null
    );

    if (
        !srsDraft ||
        !approvedSrs ||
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
            `diagramDraft_${id}_${type}`,
            null
        );

        const approval = getStoredData(
            `approvedDiagram_${id}_${type}`,
            null
        );

        if (
            !draft ||
            !approval ||
            !approval.data ||
            draft.srsContent !== approvedSrs.content ||
            approval.srsContent !== approvedSrs.content ||
            !areStoredValuesEqual(
                draft.data,
                approval.data
            )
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
        `methodologyDraft_${id}`,
        null
    );

    const approvedMethodology = getStoredData(
        `approvedMethodology_${id}`,
        null
    );

    if (
        !methodologyDraft ||
        !approvedMethodology ||
        !approvedMethodology.data ||
        !areStoredValuesEqual(
            methodologyDraft.data,
            approvedMethodology.data
        ) ||
        !areStoredValuesEqual(
            methodologyDraft.dependencies,
            dependencies
        ) ||
        !areStoredValuesEqual(
            approvedMethodology.dependencies,
            dependencies
        )
    ) {
        return false;
    }

    const sdlcDraft = getStoredData(
        `sdlcDraft_${id}`,
        null
    );

    const approvedSdlc = getStoredData(
        `approvedSdlc_${id}`,
        null
    );

    if (
        !sdlcDraft ||
        !approvedSdlc ||
        !approvedSdlc.data ||
        !areStoredValuesEqual(
            sdlcDraft.data,
            approvedSdlc.data
        ) ||
        !areStoredValuesEqual(
            sdlcDraft.dependencies,
            approvedMethodology
        ) ||
        !areStoredValuesEqual(
            approvedSdlc.dependencies,
            approvedMethodology
        )
    ) {
        return false;
    }

    return true;
}


/* 13. Central Project Lock */

function getOwnedProject(projectId) {
    // `projects` is populated by GET /api/projects; ownership is enforced by the API.
    return projects.find(project => String(project.id) === String(projectId));
}

function getSelectedOwnedProject() {
    const storedProject = getStoredData(
        "selectedIntelliSEProject",
        null
    );

    if (!storedProject) return null;

    return getOwnedProject(storedProject.id) || null;
}

function isProjectLocked(projectId) {
    return isProjectCompleted(projectId);
}

function redirectLockedProject(projectId) {
    const project = getOwnedProject(projectId);

    if (!project || !isProjectLocked(project.id)) {
        return false;
    }

    localStorage.setItem(
        "selectedIntelliSEProject",
        JSON.stringify(project)
    );

    window.location.replace(projectPageUrl(window.IntelliSERoutes.workspace, project.id));

    return true;
}

function protectCompletedProjectPages() {
    if (!isWorkflowPage || !currentUserEmail) {
        return false;
    }

    const project = getSelectedOwnedProject();

    if (!project) return false;

    return redirectLockedProject(project.id);
}

let workflowPageRedirecting = false;
if (isWorkflowPage) {
    projectContextReady.then(project => {
        if (!project) {
            workflowPageRedirecting = true;
            const error = document.getElementById("workspaceErrorMessage") ||
                document.getElementById("approvalMessage");
            if (error) error.textContent = "This project is unavailable or you do not have access to it. Return to the dashboard and choose one of your projects.";
            const errorSection = document.getElementById("workspaceErrorSection");
            if (errorSection) errorSection.hidden = false;
            else if (!error) {
                const section = document.createElement("section");
                section.className = "project-context-error";
                section.setAttribute("role", "alert");
                const message = document.createElement("p");
                message.textContent = "This project is unavailable or you do not have access to it.";
                const link = document.createElement("a");
                link.href = window.IntelliSERoutes.dashboard;
                link.textContent = "Return to Dashboard";
                section.append(message, link);
                document.querySelector("main")?.prepend(section);
            }
            return;
        }
        workflowPageRedirecting = protectCompletedProjectPages();
    });
}

function preventLockedWorkflowInteraction(event) {
    if (!isWorkflowPage) {
        return;
    }

    const project = getSelectedOwnedProject();

    if (
        workflowPageRedirecting ||
        (project && isProjectLocked(project.id))
    ) {
        event.preventDefault();
        event.stopImmediatePropagation();

        if (project && !workflowPageRedirecting) {
            workflowPageRedirecting =
                redirectLockedProject(project.id);
        }
    }
}

[
    "click",
    "submit",
    "beforeinput",
    "input",
    "change",
    "pointerdown",
    "keydown"
].forEach(function(eventName) {
    document.addEventListener(
        eventName,
        preventLockedWorkflowInteraction,
        true
    );
});

window.addEventListener("pageshow", function() {
    if (isWorkflowPage) {
        workflowPageRedirecting =
            protectCompletedProjectPages();
    }

    if (projectsList) {
        displayProjects();
    }
});

window.addEventListener("storage", function() {
    if (isWorkflowPage) {
        workflowPageRedirecting =
            protectCompletedProjectPages();
    }

    if (projectsList) {
        displayProjects();
    }
});


/* 14. Date Formatting */

function formatProjectDate(dateValue) {
    if (!dateValue) {
        return "Date unavailable";
    }

    if (
        typeof dateValue === "string" &&
        /^\d{2}\/\d{2}\/\d{4}$/.test(dateValue)
    ) {
        const parts = dateValue.split("/");

        const day = Number(parts[0]);
        const month = Number(parts[1]) - 1;
        const year = Number(parts[2]);

        const oldDate = new Date(year, month, day);

        return oldDate.toLocaleDateString("en-GB");
    }

    const date = new Date(dateValue);

    if (isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleDateString("en-GB");
}


/* 15. Show Create Project Page */

function showCreateProjectForm() {
    window.location.href = window.IntelliSERoutes.createProject;
}


/* 16. Cancel Create or Edit Project */

function hideCreateProjectForm() {
    window.location.href = window.IntelliSERoutes.dashboard;
}


/* 17. Display Projects */

function displayProjects() {
    if (!projectsList || !projectCount) return;

    projectsList.innerHTML = "";

    projectCount.textContent =
        projects.length +
        (projects.length === 1 ? " Project" : " Projects");
    updateDashboardOverview();

    if (projects.length === 0) {
        projectsList.innerHTML = `
            <div id="noProjectsMessage" class="empty-state">

                <div class="empty-icon">📁</div>

                <h3>No Projects Yet</h3>

                <p>
                    You haven't created any projects yet.
                    Start by creating your first project.
                </p>

                <button class="primary-button" id="emptyCreateButton">
                    Create Your First Project
                </button>

            </div>
        `;

        const emptyButton =
            document.getElementById("emptyCreateButton");

        if (emptyButton) {
            emptyButton.addEventListener(
                "click",
                showCreateProjectForm
            );
        }

        return;
    }

    projects.forEach(function(project) {
        const completed = isProjectCompleted(project.id);

        const projectCard = document.createElement("div");

        projectCard.className = "project-card";

        const projectTitle = document.createElement("h3");

        projectTitle.textContent =
            project.projectName || "Untitled Project";

        const projectMeta = document.createElement("div");

        projectMeta.className = "project-meta";

        const projectStatus = document.createElement("span");

        projectStatus.className = "project-status";

        projectStatus.textContent = completed ? "Completed" : (project.workflowState === "RequirementsApproved" ? "Requirements Approved" : (project.status === "Outdated" ? "Outdated" : "In Progress"));

        if (completed) {
            projectStatus.style.backgroundColor = "#e8f5ec";
            projectStatus.style.color = "#247746";
        }

        projectMeta.appendChild(projectStatus);

        const projectActions = document.createElement("div");

        projectActions.className = "project-actions";

        const viewButton = document.createElement("button");

        viewButton.className = "project-action-button";

        viewButton.textContent = completed
            ? "Open Workspace"
            : "View";

        viewButton.addEventListener("click", function() {
            viewProject(project.id);
        });

        projectActions.appendChild(viewButton);

        if (!completed) {
            const editButton = document.createElement("button");

            editButton.className =
                "project-action-button edit-project-button";

            editButton.textContent = "Edit";

            editButton.addEventListener("click", function() {
                editProject(project.id);
            });

            projectActions.appendChild(editButton);
        }

        const deleteButton = document.createElement("button");

        deleteButton.className =
            "project-action-button delete-project-button";

        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", function() {
            deleteProject(project.id);
        });

        projectActions.appendChild(deleteButton);

        projectCard.appendChild(projectTitle);
        projectCard.appendChild(projectMeta);
        projectCard.appendChild(projectActions);

        projectsList.appendChild(projectCard);
    });
}

function updateDashboardOverview() {
    const total = document.getElementById("metricProjects");
    if (!total) return;
    const completed = projects.filter(project => isProjectCompleted(project.id)).length;
    const stats = typeof window.IntelliSERoutes.dashboardStats === "function"
        ? window.IntelliSERoutes.dashboardStats(projects, isProjectCompleted)
        : {
            projects: projects.length,
            completed,
            inProgress: projects.length - completed,
            journeyMessage: projects.length
                ? "Open one of your projects to continue its next available workflow stage."
                : "Create a project to begin your software engineering journey."
        };
    total.textContent = String(stats.projects);
    document.getElementById("metricCompleted").textContent = String(stats.completed);
    document.getElementById("metricProgress").textContent = String(stats.inProgress);
    const next = document.getElementById("journeyNextStep");
    if (next) next.textContent = stats.journeyMessage;
}


/* 18. Create or Edit Project */

const editProjectId = new URLSearchParams(
    window.location.search
).get("edit");

if (createProjectForm) {

    if (editProjectId) {
        (async () => {
            let projectToEdit = getOwnedProject(editProjectId);
            if (!projectToEdit && /^\d+$/.test(editProjectId)) {
                try {
                    projectToEdit = mapProject(await loadProjectFromApi(editProjectId));
                    projects = [projectToEdit];
                } catch {
                    projectToEdit = null;
                }
            }
            if (!projectToEdit) {
                if (formErrorMessage) {
                    formErrorMessage.textContent = "Project not found or you do not have access to it.";
                    formErrorMessage.style.display = "block";
                }
                return;
            }
            if (isProjectLocked(projectToEdit.id)) {
                redirectLockedProject(projectToEdit.id);
                return;
            }
            projectNameInput.value =
                projectToEdit.projectName || "";

            projectDescriptionInput.value =
                projectToEdit.projectDescription || "";

            const pageTitle =
                document.querySelector(".get-started h2") ||
                document.querySelector(".get-started h1") ||
                document.querySelector(".create-project-header h2");

            if (pageTitle) {
                pageTitle.textContent = "Edit Project";
            }

            const submitButton =
                createProjectForm.querySelector(
                    'button[type="submit"]'
                );

            if (submitButton) {
                submitButton.textContent = "Save Changes";
            }
        })();
    }

    createProjectForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!currentUserEmail) {
            window.location.href = window.IntelliSERoutes.login;
            return;
        }

        if (editProjectId && isProjectLocked(editProjectId)) {
            redirectLockedProject(editProjectId);
            return;
        }

        const projectName = projectNameInput.value.trim();

        const projectDescription =
            projectDescriptionInput.value.trim();

        if (projectName.length < 2 || projectName.length > 200 || projectDescription.length < 20 || projectDescription.length > 10000) {
            if (formErrorMessage) {
                formErrorMessage.textContent =
                    "Enter a project name (2–200 characters) and a description (20–10,000 characters).";

                formErrorMessage.style.display = "block";

            } else {
                window.IntelliSEFeedback?.showToast("Enter a project name (2–200 characters) and a description (20–10,000 characters).", "error");
            }

            return;
        }

        if (formErrorMessage) {
            formErrorMessage.textContent = "";
            formErrorMessage.style.display = "none";
        }

        if (editProjectId) {
            const project = getOwnedProject(editProjectId);

            if (!project) {
                window.IntelliSEFeedback?.showToast("Project not found.", "error");
                window.location.href = window.IntelliSERoutes.dashboard;
                return;
            }

            if (isProjectLocked(project.id)) {
                redirectLockedProject(project.id);
                return;
            }

            try {
                await window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(project.id)}`, {
                    method: "PUT", body: JSON.stringify({ name: projectName, description: projectDescription })
                });
            } catch (error) {
                if (formErrorMessage) formErrorMessage.textContent = error.message;
                return;
            }
            project.projectName = projectName;
            project.projectDescription = projectDescription;

            const storedProject = getStoredData(
                "selectedIntelliSEProject",
                null
            );

            if (
                storedProject &&
                String(storedProject.id) === String(project.id)
            ) {
                localStorage.setItem(
                    "selectedIntelliSEProject",
                    JSON.stringify(project)
                );
            }

            window.IntelliSEFeedback?.showToast("Project updated successfully!", "success");

            window.location.href = window.IntelliSERoutes.dashboard;
            return;
        }

        const submitButton = createProjectForm.querySelector('[type="submit"]');
        if (submitButton) { submitButton.disabled = true; submitButton.dataset.originalText = submitButton.textContent; submitButton.textContent = "Creating…"; }
        try {
            const created = await window.IntelliSEApi.request("/api/projects", {
                method: "POST", body: JSON.stringify({ name: projectName, description: projectDescription })
            });
            const newProject = { id: created.id, projectName: created.name, projectDescription: created.description, createdAt: created.createdAtUtc, status: created.workflowState || "RequirementsDraft", workflowState: created.workflowState || "RequirementsDraft" };
            localStorage.setItem("selectedIntelliSEProject", JSON.stringify(newProject));
            window.location.href = projectPageUrl(window.IntelliSERoutes.requirements, created.id);
        } catch (error) {
            if (formErrorMessage) { formErrorMessage.textContent = error.message; formErrorMessage.style.display = "block"; }
            else window.IntelliSEFeedback?.showToast(error.message, "error");
            if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitButton.dataset.originalText || "Create Project"; }
        }
    });
}


/* 19. View Project */

async function viewProject(projectId) {
    const selectedProject = getOwnedProject(projectId);

    if (!selectedProject) {
        window.IntelliSEFeedback?.showToast("Project not found.", "error");
        return;
    }

    localStorage.setItem(
        "selectedIntelliSEProject",
        JSON.stringify(selectedProject)
    );

    if (isProjectCompleted(selectedProject.id)) {
        window.location.href = projectPageUrl(window.IntelliSERoutes.workspace, selectedProject.id);
        return;
    }

    const id = String(selectedProject.id);
    let srsIsCurrent = false;
    let architectureIsCurrent = false;
    let requirementsAreApproved = false;
    try {
        const [requirements, srs, architecture] = await Promise.all([
            window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(id)}/requirements`),
            window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(id)}/srs`),
            window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(id)}/architecture`)
        ]);
        srsIsCurrent = Boolean(srs?.isApproved);
        architectureIsCurrent = Boolean(architecture?.isApproved);
        requirementsAreApproved = Boolean(requirements?.requirementsApproved);
        if (srs?.draft?.content && srs.latestApprovedVersion) localStorage.setItem(`approvedSrs_${id}`, JSON.stringify({ content: srs.draft.content, version: srs.latestApprovedVersion }));
        if (architecture?.approvedArchitecture && architectureIsCurrent) localStorage.setItem(`approvedArchitecture_${id}`, JSON.stringify({ content: architecture.approvedArchitecture.content, version: architecture.approvedArchitecture.versionNumber, srsVersionNumber: architecture.srsVersionNumber }));
    } catch (error) {
        console.warn("Could not inspect project workflow status before navigation.", error);
    }
    const legacyDiagramTypes = ["context", "useCase", "activity", "object"];
    const hasLegacyDiagramApprovals = legacyDiagramTypes.every(type => getStoredData(`approvedDiagram_${id}_${type}`, null));
    const page = !requirementsAreApproved ? window.IntelliSERoutes.requirements : !srsIsCurrent ? window.IntelliSERoutes.srs : architectureIsCurrent || hasLegacyDiagramApprovals ? window.IntelliSERoutes.diagrams : window.IntelliSERoutes.architecture;
    window.location.href = projectPageUrl(page, selectedProject.id);
}


/* 20. Edit Project */

function editProject(projectId) {
    const project = getOwnedProject(projectId);

    if (!project) {
        window.IntelliSEFeedback?.showToast("Project not found.", "error");
        return;
    }

    if (isProjectLocked(project.id)) {
        redirectLockedProject(project.id);
        return;
    }

    window.location.href =
        `${window.IntelliSERoutes.createProject}?edit=${encodeURIComponent(projectId)}`;
}


/* 21. Delete Project */

async function deleteProject(projectId) {
    const project = getOwnedProject(projectId);

    if (!project) {
        window.IntelliSEFeedback?.showToast("Project not found.", "error");
        return;
    }

    const confirmDelete = await window.IntelliSEFeedback.confirmInline(
        "Delete this project? Its saved project record will be removed.",
        { acceptText: "Delete", danger: true }
    );

    if (!confirmDelete) return;

    try {
        await window.IntelliSEApi.request(`/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
    } catch (error) { window.IntelliSEFeedback?.showToast(error.message, "error"); return; }

    allProjects = allProjects.filter(project => String(project.id) !== String(projectId));
    projects = projects.filter(project => String(project.id) !== String(projectId));

    const storedProject = getStoredData(
        "selectedIntelliSEProject",
        null
    );

    if (
        storedProject &&
        String(storedProject.id) === String(projectId)
    ) {
        localStorage.removeItem(
            "selectedIntelliSEProject"
        );
    }

    saveProjects();

    displayProjects();

    window.IntelliSEFeedback?.showToast("Project deleted successfully!", "success");
}


/* 22. Event Listeners */

if (createProjectButton) {
    createProjectButton.addEventListener(
        "click",
        showCreateProjectForm
    );
}

if (cancelProjectButton) {
    cancelProjectButton.addEventListener(
        "click",
        hideCreateProjectForm
    );
}


/* 23. Initialize Dashboard */

if (projectsList) {
    try {
        displayProjects();
    } catch (error) {
        console.error("Unable to render the initial project list.", error);
    }
    refreshOwnedProjects();
}

// Shared visual shell for authenticated feature pages. Page scripts and IDs remain intact.
if (!document.body.classList.contains("auth-page") && !document.body.classList.contains("landing-page") && document.querySelector("main")) {
    document.body.classList.add("app-page");
    const path = location.pathname;
    const admin = path.includes("/admin/");
    const entries = admin
        ? [["⌂", "Admin Dashboard", window.IntelliSERoutes.adminDashboard]]
        : [["⌂", "Dashboard", window.IntelliSERoutes.dashboard], ["＋", "New Project", window.IntelliSERoutes.createProject], ["▱", "My Projects", window.IntelliSERoutes.dashboard + "#projects"]];
    const sidebar = document.createElement("aside");
    sidebar.className = "app-sidebar";
    sidebar.setAttribute("aria-label", "Main navigation");
    const brand = document.createElement("a");
    brand.className = "sidebar-brand";
    brand.href = window.IntelliSERoutes.home;
    brand.setAttribute("aria-label", "IntelliSE Home");
    brand.innerHTML = '<img class="intellise-logo" src="/assets/images/intellise-logo.svg" alt="IntelliSE">';
    const nav = document.createElement("nav");
    entries.forEach(([icon, label, href]) => {
        const link = document.createElement("a");
        link.href = href;
        link.innerHTML = `<span class="side-icon" aria-hidden="true">${icon}</span><span>${label}</span>`;
        nav.appendChild(link);
    });
    if (!admin) [["✓", "Approvals", window.IntelliSERoutes.approvals], ["⇩", "Exports", window.IntelliSERoutes.exports]].forEach(([icon, label, href]) => {
        const link = document.createElement("a");
        link.href = href;
        link.innerHTML = `<span class="side-icon" aria-hidden="true">${icon}</span><span>${label}</span>`;
        nav.appendChild(link);
    });
    const footer = document.createElement("div");
    footer.className = "sidebar-footer";
    footer.innerHTML = `<a class="sidebar-account" href="${window.IntelliSERoutes.account}">⚙ &nbsp; Account Settings</a><button class="sidebar-logout" type="button" data-logout>↪ &nbsp; Logout</button>`;
    const navigationLinks = [...nav.querySelectorAll("a"), footer.querySelector(".sidebar-account")];
    const updateActiveNavigation = () => {
        const currentUrl = new URL(window.location.href);
        const targets = navigationLinks.map(link => ({
            link,
            url: new URL(link.href, currentUrl)
        }));
        const exactMatch = targets.find(({ url }) =>
            url.pathname === currentUrl.pathname && url.hash === currentUrl.hash
        );
        const activeLink = exactMatch || targets.find(({ url }) =>
            url.pathname === currentUrl.pathname && !url.hash
        )?.link;

        navigationLinks.forEach(link => {
            if (link === activeLink) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
    };
    updateActiveNavigation();
    window.addEventListener("hashchange", updateActiveNavigation);
    sidebar.append(brand, nav, footer);
    const menu = document.createElement("button");
    menu.type = "button";
    menu.className = "app-menu-toggle";
    menu.textContent = "☰ Menu";
    menu.setAttribute("aria-expanded", "false");
    menu.addEventListener("click", () => {
        const opened = document.body.classList.toggle("nav-open");
        menu.setAttribute("aria-expanded", String(opened));
    });
    document.body.prepend(sidebar, menu);
    const main = document.querySelector("main");
    const topbar = document.createElement("div");
    topbar.className = "app-topbar";
    topbar.innerHTML = `<a href="${window.IntelliSERoutes.account}" aria-label="Account settings">♙</a>`;
    main.prepend(topbar);
}

// Overview is refreshed by displayProjects after the authenticated API fetch.
updateDashboardOverview();


/* 24. Requirements Analysis Page */

if (analysisProjectName) {
    projectContextReady.then(analysisProject => {
        if (!analysisProject || !currentUserEmail || workflowPageRedirecting) return;
        analysisProjectName.textContent =
            analysisProject.projectName || "Untitled Project";

        if (analysisProjectDescription) {
            analysisProjectDescription.textContent =
                analysisProject.projectDescription ||
                "No description available.";
        }

        if (analysisProjectStatus) {
            analysisProjectStatus.textContent =
                isProjectCompleted(analysisProject.id)
                    ? "Completed"
                    : analysisProject.status || "New Project";
        }

        if (analysisProjectDate) {
            analysisProjectDate.textContent =
                formatProjectDate(analysisProject.createdAt);
        }
    });
}


/* 25. Start Requirements Analysis */

if (startAnalysisButton) {
    startAnalysisButton.addEventListener("click", function() {
        const project = getSelectedOwnedProject();

        if (project && redirectLockedProject(project.id)) {
            return;
        }

        window.IntelliSEFeedback?.showToast("AI Requirements Analysis will be connected in the next step.", "info");
    });
}
