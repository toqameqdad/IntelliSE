const routes = {
    home: "/index.html",
    login: "/pages/auth/login.html",
    signup: "/pages/auth/signup.html",
    dashboard: "/pages/dashboard/dashboard.html",
    approvals: "/pages/approvals/approvals.html",
    exports: "/pages/exports/exports.html",
    createProject: "/pages/dashboard/create-project.html",
    requirements: "/pages/requirements/requirements-analysis.html",
    srs: "/pages/srs/srs.html",
    architecture: "/pages/architecture/architecture.html",
    diagrams: "/pages/diagrams/diagrams.html",
    methodology: "/pages/methodology/methodology.html",
    sdlc: "/pages/sdlc/sdlc.html",
    isWorkflowPage(pathname) {
        const page = String(pathname ?? "").split("/").filter(Boolean).pop() || "";
        const pageName = page.toLowerCase().replace(/\.html$/i, "");
        return ["requirements-analysis", "srs", "architecture", "diagrams", "methodology", "sdlc"].includes(pageName);
    },
    isWorkspacePage(pathname) {
        const page = String(pathname ?? "").split("/").filter(Boolean).pop() || "";
        return page.toLowerCase().replace(/\.html$/i, "") === "workspace";
    },
    workspace: "/pages/workspace/workspace.html",
    account: "/pages/account/account-settings.html",
    adminDashboard: "/pages/admin/admin-dashboard.html",
    adminUserDetails: "/pages/admin/admin-user-details.html",
    adminUserDetailsUrl(userId) {
        const id = String(userId ?? "");
        if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1) {
            throw new TypeError("A valid user ID is required.");
        }
        return `${routes.adminUserDetails}?userId=${encodeURIComponent(id)}`;
    },
    projectUrl(page, projectId) {
        const requestedPage = typeof page === "string" ? page.trim() : "";
        const knownPages = new Set([
            routes.home, routes.login, routes.signup, routes.dashboard, routes.createProject,
            routes.requirements, routes.srs, routes.architecture, routes.diagrams, routes.methodology,
            routes.sdlc, routes.workspace, routes.account, routes.adminDashboard, routes.adminUserDetails
        ].filter(Boolean).map(value => value.replace(/\.html$/i, "")));
        const pagePath = requestedPage.split(/[?#]/, 1)[0];
        if (!pagePath || /(?:^|\/)(?:undefined|null)(?:\/|$)/i.test(pagePath) || !knownPages.has(pagePath.replace(/\.html$/i, ""))) {
            throw new TypeError("A valid IntelliSE page route is required.");
        }
        const id = String(projectId ?? "");
        if (!/^\d+$/.test(id) || Number(id) < 1) {
            throw new TypeError("A valid project ID is required.");
        }
        return `${pagePath}?projectId=${encodeURIComponent(id)}`;
    },
    loadProject(projectId, api = window.IntelliSEApi) {
        const id = String(projectId ?? "");
        if (!/^\d+$/.test(id) || Number(id) < 1) {
            throw new TypeError("A valid project ID is required.");
        }
        if (!api?.request) throw new TypeError("The authenticated API client is unavailable.");
        return api.request(`/api/projects/${encodeURIComponent(id)}`);
    },
    dashboardStats(projects, isProjectCompleted) {
        const completed = projects.filter(project => isProjectCompleted(project.id)).length;
        return {
            projects: projects.length,
            completed,
            inProgress: projects.length - completed,
            journeyMessage: projects.length
                ? "Open one of your projects to continue its next available workflow stage."
                : "Create a project to begin your software engineering journey."
        };
    }
};

window.IntelliSERoutes = Object.freeze(routes);
