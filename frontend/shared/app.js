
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

const currentPage =
    window.location.pathname.split("/").pop();

const workflowPages = [
    "requirements-analysis.html",
    "srs.html",
    "diagrams.html",
    "methodology.html",
    "sdlc.html"
];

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
    projects = allProjects.filter(function(project) {
        return project.ownerEmail &&
            project.ownerEmail.toLowerCase() === currentUserEmail;
    });
}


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
    return allProjects.find(function(project) {
        return String(project.id) === String(projectId) &&
            project.ownerEmail &&
            project.ownerEmail.toLowerCase() === currentUserEmail;
    });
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

    window.location.replace(window.IntelliSERoutes.workspace);

    return true;
}

function protectCompletedProjectPages() {
    if (!workflowPages.includes(currentPage) || !currentUserEmail) {
        return false;
    }

    const project = getSelectedOwnedProject();

    if (!project) {
        window.location.replace(window.IntelliSERoutes.dashboard);
        return true;
    }

    return redirectLockedProject(project.id);
}

let workflowPageRedirecting =
    protectCompletedProjectPages();

function preventLockedWorkflowInteraction(event) {
    if (!workflowPages.includes(currentPage)) {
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
    if (workflowPages.includes(currentPage)) {
        workflowPageRedirecting =
            protectCompletedProjectPages();
    }

    if (projectsList) {
        displayProjects();
    }
});

window.addEventListener("storage", function() {
    if (workflowPages.includes(currentPage)) {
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

        const projectDescription = document.createElement("p");

        projectDescription.className = "project-description";

        projectDescription.textContent =
            project.projectDescription ||
            "No description available.";

        const projectMeta = document.createElement("div");

        projectMeta.className = "project-meta";

        const projectStatus = document.createElement("span");

        projectStatus.className = "project-status";

        projectStatus.textContent = completed ? "Completed" : (project.status === "Outdated" ? "Outdated" : "In Progress");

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
        projectCard.appendChild(projectDescription);
        projectCard.appendChild(projectMeta);
        projectCard.appendChild(projectActions);

        projectsList.appendChild(projectCard);
    });
}


/* 18. Create or Edit Project */

const editProjectId = new URLSearchParams(
    window.location.search
).get("edit");

if (createProjectForm) {

    if (editProjectId) {
        const projectToEdit = getOwnedProject(editProjectId);

        if (!projectToEdit) {
            alert("Project not found.");
            window.location.replace(window.IntelliSERoutes.dashboard);

        } else if (isProjectLocked(projectToEdit.id)) {
            redirectLockedProject(projectToEdit.id);

        } else {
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
        }
    }

    createProjectForm.addEventListener("submit", function(event) {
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

        if (!projectName || !projectDescription) {
            if (formErrorMessage) {
                formErrorMessage.textContent =
                    "Please complete all project information.";

                formErrorMessage.style.display = "block";

            } else {
                alert("Please complete all project information.");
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
                alert("Project not found.");
                window.location.href = window.IntelliSERoutes.dashboard;
                return;
            }

            if (isProjectLocked(project.id)) {
                redirectLockedProject(project.id);
                return;
            }

            project.projectName = projectName;
            project.projectDescription = projectDescription;

            saveProjects();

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

            alert("Project updated successfully!");

            window.location.href = window.IntelliSERoutes.dashboard;
            return;
        }

        const newProject = {
            id: Date.now().toString(),
            ownerEmail: currentUserEmail,
            projectName: projectName,
            projectDescription: projectDescription,
            createdAt: new Date().toISOString(),
            status: "New Project"
        };

        allProjects.push(newProject);

        projects.push(newProject);

        saveProjects();

        alert("Your project has been created successfully!");

        window.location.href = window.IntelliSERoutes.dashboard;
    });
}


/* 19. View Project */

function viewProject(projectId) {
    const selectedProject = getOwnedProject(projectId);

    if (!selectedProject) {
        alert("Project not found.");
        return;
    }

    localStorage.setItem(
        "selectedIntelliSEProject",
        JSON.stringify(selectedProject)
    );

    if (isProjectCompleted(selectedProject.id)) {
        window.location.href = window.IntelliSERoutes.workspace;
        return;
    }

    window.location.href = window.IntelliSERoutes.requirements;
}


/* 20. Edit Project */

function editProject(projectId) {
    const project = getOwnedProject(projectId);

    if (!project) {
        alert("Project not found.");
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

function deleteProject(projectId) {
    const project = getOwnedProject(projectId);

    if (!project) {
        alert("Project not found.");
        return;
    }

    const confirmDelete = confirm(
        "Are you sure you want to delete this project?"
    );

    if (!confirmDelete) return;

    allProjects = allProjects.filter(function(project) {
        return !(
            String(project.id) === String(projectId) &&
            project.ownerEmail &&
            project.ownerEmail.toLowerCase() === currentUserEmail
        );
    });

    projects = projects.filter(function(project) {
        return String(project.id) !== String(projectId);
    });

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

    alert("Project deleted successfully!");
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
    displayProjects();
}

// Shared visual shell for authenticated feature pages. Page scripts and IDs remain intact.
if (!document.body.classList.contains("auth-page") && !document.body.classList.contains("landing-page") && document.querySelector("main")) {
    document.body.classList.add("app-page");
    const path = location.pathname;
    const admin = path.includes("/admin/");
    const entries = admin
        ? [["⌂", "Admin Dashboard", window.IntelliSERoutes.adminDashboard], ["♙", "User Details", window.IntelliSERoutes.adminUserDetails]]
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
        if (path === href || (label === "My Projects" && path.endsWith("dashboard.html"))) link.setAttribute("aria-current", "page");
        nav.appendChild(link);
    });
    if (!admin) ["Approvals", "Exports"].forEach(label => {
        const item = document.createElement("span");
        item.className = "sidebar-unavailable";
        item.innerHTML = `<span class="side-icon" aria-hidden="true">${label === "Approvals" ? "✓" : "⇩"}</span>${label}<small>Not available yet</small>`;
        nav.appendChild(item);
    });
    const footer = document.createElement("div");
    footer.className = "sidebar-footer";
    footer.innerHTML = `<a class="sidebar-account" href="${window.IntelliSERoutes.account}">⚙ &nbsp; Account Settings</a><button class="sidebar-logout" type="button" data-logout>↪ &nbsp; Logout</button>`;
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

// Dashboard overview mirrors the current owned project collection only.
const metricProjects = document.getElementById("metricProjects");
if (metricProjects) {
    const completedCount = projects.filter(project => isProjectCompleted(project.id)).length;
    metricProjects.textContent = String(projects.length);
    document.getElementById("metricCompleted").textContent = String(completedCount);
    document.getElementById("metricProgress").textContent = String(projects.length - completedCount);
    const next = document.getElementById("journeyNextStep");
    if (projects.length) next.textContent = "Open one of your projects to continue its next available workflow stage.";
}


/* 24. Requirements Analysis Page */

if (analysisProjectName && !workflowPageRedirecting) {
    const analysisProject = getSelectedOwnedProject();

    if (!analysisProject || !currentUserEmail) {
        window.location.replace(window.IntelliSERoutes.dashboard);

    } else {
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
    }
}


/* 25. Start Requirements Analysis */

if (startAnalysisButton && !workflowPageRedirecting) {
    startAnalysisButton.addEventListener("click", function() {
        const project = getSelectedOwnedProject();

        if (project && redirectLockedProject(project.id)) {
            return;
        }

        alert(
            "AI Requirements Analysis will be connected in the next step."
        );
    });
}
