(() => {
    const $ = id => document.getElementById(id);
    const api = window.IntelliSEApi;
    const sections = [
        ["Architecture Overview", "A concise description of the system boundary and its structural approach."],
        ["Architecture Style and Justification", "The selected style and the project-specific reasons it fits."],
        ["System Components and Responsibilities", "Major components, ownership boundaries, and responsibilities."],
        ["Technology Stack and Justification", "Platforms, frameworks, storage, and the rationale for each choice."],
        ["Component Interactions and Communication", "Key interaction paths and communication patterns."],
        ["Data Architecture", "Important data domains, persistence, and movement through the system."],
        ["Deployment Architecture", "Runtime topology and deployment boundaries."],
        ["Security and Scalability Considerations", "Trust boundaries, security controls, and scaling approach."],
        ["Key Architecture Decisions and Trade-offs", "Significant decisions, alternatives, and accepted trade-offs."]
    ];
    const state = { project: null, endpoint: null, srsApproved: false, srsVersion: null, draftSrsVersion: null, rowVersion: null, approved: false, hasApprovedVersion: false, draftIsApproved: false, currentVersion: null, approvedSrsVersion: null, content: "", sections: [], selectedVersion: null, busy: false, confirming: false, dirty: false, readOnly: false, editMode: false, editSnapshot: null };
    const loadPanel = $("architectureLoadPanel");
    const loadTitle = $("architectureLoadTitle");
    const loadMessage = $("architectureLoadMessage");
    const loadActions = $("architectureLoadActions");
    const workspace = $("architectureWorkspace");
    const statusBadge = $("architectureStatusBadge");
    const statusText = $("architectureStatusText");
    const editorRoot = $("architectureSections");
    const message = (text = "", kind = "") => {
        const target = $("architectureMessage");
        target.textContent = text;
        target.dataset.kind = kind;
    };

    function setStatus(label, kind = "loading") {
        statusText.textContent = label;
        statusBadge.dataset.status = kind;
    }

    function setLoading(title, description) {
        loadPanel.hidden = false;
        loadPanel.dataset.state = "loading";
        loadTitle.textContent = title;
        loadMessage.textContent = description;
        loadActions.hidden = true;
        setStatus(title, "loading");
    }

    function setFailure(kind, title, description, options = {}) {
        loadPanel.hidden = false;
        loadPanel.dataset.state = kind;
        loadTitle.textContent = title;
        loadMessage.textContent = description;
        loadActions.hidden = false;
        $("architectureRetry").hidden = !options.retry;
        setStatus(kind === "unauthorized" ? "Sign-in required" : "Unavailable", "error");
        workspace.hidden = true;
    }

    function classifyError(error, context) {
        if (error?.status === 401) return { kind: "unauthorized", title: "Sign-in required", description: "Your session could not be verified. Sign in again, then reopen this project.", retry: false };
        if (error?.status === 403) return { kind: "unauthorized", title: "Access denied", description: "Your account is not authorized to access this project. Project ownership checks remain in effect.", retry: false };
        if (error?.status === 404) return { kind: "unavailable", title: "Project unavailable", description: "The project was not found or is not available to this account. Return to My Projects and choose an accessible project.", retry: false };
        if (error?.code === "missing-project") return { kind: "unavailable", title: "Choose a project", description: error.message || "Open Architecture Design from My Projects so a project can be loaded.", retry: false };
        if (error?.code === "timeout" || error?.name === "TimeoutError") return { kind: "error", title: `${context} timed out`, description: "The local API did not respond in time. Check that the backend is running, then retry.", retry: true };
        return { kind: "error", title: `${context} failed`, description: error?.message || "The local API could not complete the request. Check your connection and retry.", retry: true };
    }

    function parseDocument(content) {
        const result = sections.map(([title]) => ({ title, content: "" }));
        const lines = String(content || "").split(/\r?\n/);
        let active = -1;
        for (const line of lines) {
            const match = line.match(/^##\s+(.+?)\s*$/);
            if (match) {
                const index = result.findIndex(section => section.title.toLowerCase() === match[1].trim().toLowerCase());
                active = index;
                continue;
            }
            if (active >= 0) result[active].content += `${result[active].content ? "\n" : ""}${line}`;
        }
        return result.map(section => ({ ...section, content: section.content.trim() }));
    }

    function serializeDocument() {
        return `# Architecture Design\n\nProject: ${state.project.name || state.project.projectName || "Project"}\nApproved SRS: Version ${state.srsVersion}\n\nDocument status: Draft\n${state.sections.map(section => `\n## ${section.title}\n\n${section.content.trim()}`).join("\n")}\n`;
    }

    function textOnly(value, fallback = "Not specified") {
        const cleaned = String(value || "").replace(/[`*_#]/g, " ").replace(/\s+/g, " ").trim();
        return cleaned || fallback;
    }

    function firstLine(value) {
        const line = String(value || "").split(/\r?\n/).map(item => item.replace(/^\s*[-*\d.)]+\s*/, "").trim()).find(Boolean) || "Not specified";
        return line.split(/(?<=[.!?])\s+/)[0];
    }

    function technologySummary(value) {
        const text = String(value || "");
        const categories = ["Frontend", "Backend", "Database", "Caching/Broker", "Caching", "Messaging", "External integrations", "Infrastructure", "Deployment"];
        const found = [];
        for (const category of categories) {
            const escapedCategory = category.replace("/", "\\/");
            const match = text.match(new RegExp(`(?:^|[\\n.;])\\s*${escapedCategory}\\s*:\\s*([^\\n.;]+)`, "i"));
            if (!match) continue;
            const label = category === "Caching/Broker" ? "Caching" : category;
            const technology = match[1].split(/\s+for\s+/i)[0].trim().replace(/[,.]$/, "");
            found.push(`${label}: ${technology}`);
        }
        return found.length ? found.join(" · ") : firstLine(text);
    }

    function countStructuredItems(value) {
        return String(value || "").split(/\r?\n/).filter(line => /^\s*(?:[-*•]|\d+[.)])\s+/.test(line)).length;
    }

    function updateOverview() {
        const hasContent = state.sections.some(section => section.content.trim());
        $("architectureOverview").hidden = !hasContent;
        if (!hasContent) return;
        const byTitle = title => state.sections.find(section => section.title === title)?.content || "";
        $("overviewStyle").textContent = firstLine(byTitle("Architecture Style and Justification"));
        $("overviewJustification").textContent = firstLine(byTitle("Architecture Overview"));
        const componentCount = countStructuredItems(byTitle("System Components and Responsibilities"));
        $("overviewComponents").textContent = componentCount ? String(componentCount) : "—";
        const stackLines = byTitle("Technology Stack and Justification").split(/\r?\n/).map(line => line.replace(/^\s*[-*]\s*/, "").trim()).filter(Boolean);
        $("overviewTechnology").textContent = stackLines.length ? technologySummary(stackLines.join(" ")) : "—";
        $("overviewApproval").textContent = state.draftIsApproved ? "Approved" : state.approved ? `Draft · Version ${state.currentVersion} approved` : state.hasApprovedVersion ? "Draft · earlier approval retained" : "Draft";
        $("overviewApprovalDetail").textContent = state.approved ? `Version ${state.currentVersion} · approved${state.draftIsApproved ? " and locked" : " · immutable"}` : state.hasApprovedVersion ? `Approved Version ${state.currentVersion} · SRS ${state.approvedSrsVersion}${state.srsApproved ? ` · current SRS ${state.srsVersion}` : ""}` : "Changes can be reviewed before approval";
    }

    function renderSections() {
        editorRoot.replaceChildren();
        state.sections.forEach((section, index) => {
            const details = document.createElement("details");
            details.className = "architecture-section";
            details.open = index === 0;
            const summary = document.createElement("summary");
            summary.className = "architecture-section-summary";
            const number = document.createElement("span");
            number.className = "architecture-section-number";
            number.textContent = String(index + 1).padStart(2, "0");
            const heading = document.createElement("span");
            heading.className = "architecture-section-heading";
            const title = document.createElement("strong");
            title.textContent = section.title;
            const hint = document.createElement("small");
            hint.textContent = section.description || "Architecture design notes";
            const chevron = document.createElement("span");
            chevron.className = "architecture-section-chevron";
            chevron.setAttribute("aria-hidden", "true");
            chevron.textContent = "⌄";
            heading.append(title, hint);
            summary.append(number, heading, chevron);
            const body = document.createElement("div");
            body.className = "architecture-section-body";
            if (!state.editMode || state.readOnly) {
                const content = document.createElement("div");
                content.className = "architecture-section-content";
                if (section.content.trim() && window.IntelliSEMarkdown) content.innerHTML = window.IntelliSEMarkdown.render(section.content);
                else if (section.content.trim()) content.textContent = section.content;
                else {
                    content.classList.add("architecture-section-empty");
                    content.textContent = "No content recorded for this section.";
                }
                body.append(content);
            } else {
                const textarea = document.createElement("textarea");
                textarea.className = "architecture-section-editor";
                textarea.setAttribute("aria-label", `${section.title} section`);
                textarea.value = section.content;
                textarea.readOnly = state.readOnly || state.draftIsApproved || state.selectedVersion !== null || state.busy;
                textarea.placeholder = "Add the architecture decisions and supporting detail for this section.";
                textarea.addEventListener("input", () => {
                    state.sections[index].content = textarea.value;
                    state.dirty = true;
                    $("architectureSave").disabled = state.busy || state.readOnly || state.draftIsApproved;
                    $("architectureApprove").disabled = state.busy || !isValidForApproval();
                    updateOverview();
                    const footer = body.querySelector(".architecture-unsaved");
                    if (footer) footer.textContent = "Unsaved changes";
                    message("Unsaved changes", "working");
                });
                const footer = document.createElement("div");
                footer.className = "architecture-section-footer";
                const source = document.createElement("span");
                source.textContent = "Section content";
                const unsaved = document.createElement("span");
                unsaved.className = "architecture-unsaved";
                unsaved.textContent = state.dirty ? "Unsaved changes" : "";
                footer.append(source, unsaved);
                body.append(textarea, footer);
            }
            details.append(summary, body);
            editorRoot.append(details);
        });
        updateOverview();
    }

    function isValidForApproval() {
        return state.sections.length === sections.length && state.sections.every(section => section.content.trim().length >= 12);
    }

    let confirmationPromise = null;
    function requestConfirmation(title, copy, actionLabel) {
        if (confirmationPromise) return confirmationPromise;
        const dialog = $("architectureConfirmDialog");
        if (!dialog.showModal) return Promise.resolve(false);
        const trigger = document.activeElement;
        $("architectureDialogTitle").textContent = title;
        $("architectureDialogCopy").textContent = copy;
        $("architectureDialogConfirm").textContent = actionLabel;
        dialog.showModal();
        $("architectureDialogCancel").focus?.();
        confirmationPromise = new Promise(resolve => dialog.addEventListener("close", () => {
            const approved = dialog.returnValue === "confirm";
            confirmationPromise = null;
            if (trigger?.isConnected) trigger.focus?.();
            resolve(approved);
        }, { once: true }));
        return confirmationPromise;
    }

    function updateActions() {
        const hasDocument = state.sections.some(section => section.content.trim());
        const activeStage = state.approved ? 4 : 3;
        document.querySelectorAll(".architecture-stage-nav a[data-stage]").forEach(link => {
            const number = Number(link.dataset.stage);
            const completed = number < activeStage;
            const locked = number > activeStage;
            link.dataset.stageState = completed ? "completed" : locked ? "locked" : "active";
            if (number === activeStage && state.srsApproved) link.setAttribute("aria-current", "step");
            else link.removeAttribute("aria-current");
            if (locked) {
                link.setAttribute("aria-disabled", "true");
                link.tabIndex = -1;
            } else {
                link.removeAttribute("aria-disabled");
                link.removeAttribute("tabindex");
            }
        });
        $("architectureEmptyState").hidden = !state.srsApproved || hasDocument;
        $("architectureDocument").hidden = !state.srsApproved || !hasDocument;
        $("architectureGenerate").hidden = !state.srsApproved || hasDocument;
        $("architectureGenerate").disabled = state.busy;
        $("architectureRegenerate").hidden = !state.srsApproved || !hasDocument || state.selectedVersion !== null;
        $("architectureRegenerate").disabled = state.busy;
        $("architectureSave").hidden = !hasDocument || state.readOnly || state.draftIsApproved || state.selectedVersion !== null;
        $("architectureSave").disabled = state.busy || !state.dirty;
        $("architectureApprove").hidden = !hasDocument || state.readOnly || state.draftIsApproved || state.selectedVersion !== null;
        $("architectureApprove").disabled = state.busy || !isValidForApproval();
        $("architectureEdit").hidden = !hasDocument || state.readOnly || state.draftIsApproved || state.selectedVersion !== null || state.editMode;
        $("architectureEdit").disabled = state.busy;
        $("architectureView").hidden = !state.editMode;
        $("architectureCancel").hidden = !state.editMode;
        $("architectureView").disabled = state.busy;
        $("architectureCancel").disabled = state.busy;
        $("architectureSave").hidden = !hasDocument || state.draftIsApproved || state.selectedVersion !== null || !state.editMode;
        const continueLink = $("continueToDiagrams");
        continueLink.hidden = !state.approved || !state.project?.id;
        if (state.project?.id) continueLink.href = window.IntelliSERoutes.projectUrl("/pages/diagrams/diagrams.html", state.project.id);
        if (state.approved) {
            setStatus(state.draftIsApproved ? `Approved · Version ${state.currentVersion}` : `Draft · Version ${state.currentVersion} remains approved`, "approved");
        } else if (state.hasApprovedVersion) {
            setStatus(`Previous approval · Version ${state.currentVersion} · SRS ${state.approvedSrsVersion}`, "ready");
        } else if (hasDocument) {
            setStatus("Draft in progress", "ready");
        } else if (state.srsApproved) {
            setStatus("Ready to generate", "ready");
        }
    }

    function renderData(data, options = {}) {
        state.srsApproved = Boolean(data?.srsApproved);
        state.srsVersion = data?.srsVersionNumber || null;
        state.draftSrsVersion = data?.draft?.srsVersionNumber || null;
        state.rowVersion = data?.draft?.rowVersion || data?.rowVersion || null;
        state.currentVersion = data?.latestApprovedVersion || data?.approvedArchitecture?.versionNumber || null;
        state.approved = Boolean(data?.isApproved);
        state.hasApprovedVersion = Boolean(data?.hasApprovedVersion ?? data?.approvedArchitecture);
        state.approvedSrsVersion = data?.approvedArchitecture?.srsVersionNumber || null;
        state.draftIsApproved = Boolean(data?.draftIsApproved ?? (state.approved && data?.draft?.content === data?.approvedArchitecture?.content));
        const content = options.content ?? data?.draft?.content ?? data?.approvedArchitecture?.content ?? "";
        if (!state.draftSrsVersion) {
            const baseline = String(content).match(/^Approved SRS:\s*Version\s+(\d+)/m);
            state.draftSrsVersion = baseline ? Number(baseline[1]) : null;
        }
        state.selectedVersion = options.selectedVersion ?? null;
        state.readOnly = Boolean(options.readOnly || state.draftIsApproved || state.selectedVersion !== null || (state.srsApproved && state.draftSrsVersion && state.draftSrsVersion !== state.srsVersion));
        state.editMode = false;
        state.editSnapshot = null;
        state.content = content;
        state.sections = parseDocument(content).map((section, index) => ({ ...section, description: sections[index][1] }));
        state.dirty = false;
        $("architectureLoadPanel").hidden = true;
        workspace.hidden = false;
        $("architectureProjectName").textContent = data?.project?.name || state.project?.name || state.project?.projectName || "Project architecture";
        $("architectureProjectDescription").textContent = data?.project?.description || state.project?.description || state.project?.projectDescription || "";
        $("architectureSrsStatus").textContent = state.srsApproved ? `Approved SRS · Version ${state.srsVersion}` : "No current approved SRS";
        $("architectureVersionStatus").textContent = state.selectedVersion !== null ? `Viewing · Version ${state.selectedVersion}` : state.draftIsApproved ? `Approved · Version ${state.currentVersion}` : state.approved ? `Draft available · Version ${state.currentVersion} remains approved` : state.hasApprovedVersion ? `Draft available · prior Version ${state.currentVersion} approved for SRS ${state.approvedSrsVersion}` : (content ? "Draft available" : "Not generated");
        const updatedAt = data?.draft?.updatedAtUtc;
        $("architectureUpdatedAt").textContent = updatedAt ? new Date(updatedAt).toLocaleString() : (data?.approvedArchitecture?.approvedAtUtc ? new Date(data.approvedArchitecture.approvedAtUtc).toLocaleString() : "Not saved");
        $("architectureNoSrs").hidden = state.srsApproved;
        $("architectureSrsLink").href = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.srs, state.project.id);
        $("architectureDocumentHint").textContent = state.selectedVersion !== null ? `Viewing immutable approved version ${state.selectedVersion}.` : state.draftIsApproved ? `Approved architecture · Version ${state.currentVersion} · Sections are read-only.` : state.approved ? `Editing the current draft. Approved Version ${state.currentVersion} remains immutable and available in Version History.` : state.hasApprovedVersion ? `The immutable Version ${state.currentVersion} was approved for SRS ${state.approvedSrsVersion}. The current approved SRS is Version ${state.srsVersion}, so this older approval cannot unlock diagrams. The saved draft is based on SRS ${state.draftSrsVersion}.` : "Review each decision against the approved SRS. Changes remain local until you save the draft.";
        renderSections();
        updateActions();
        if (!state.srsApproved) setStatus("Approved SRS required", "error");
        else if (!content) setStatus("Ready to generate", "ready");
    }

    async function withTimeout(promise, milliseconds, label) {
        let timer;
        try {
            return await Promise.race([
                promise,
                new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out.`), { code: "timeout" })), milliseconds); })
            ]);
        } finally { clearTimeout(timer); }
    }

    async function loadVersions() {
        const select = $("architectureVersions");
        const prior = select.value;
        select.replaceChildren(new Option("Current draft", ""));
        try {
            const versions = await api.request(`${state.endpoint}/versions`, { timeoutMs: 12_000 });
            versions.forEach(version => select.add(new Option(`Version ${version.versionNumber} · ${new Date(version.approvedAtUtc).toLocaleDateString()}`, String(version.versionNumber))));
            if (versions.length) {
                state.hasApprovedVersion = true;
                state.approvedSrsVersion ||= versions[0].srsVersionNumber || null;
                if (!state.draftSrsVersion) {
                    const baseline = state.content.match(/^Approved SRS:\s*Version\s+(\d+)/m);
                    state.draftSrsVersion = baseline ? Number(baseline[1]) : null;
                }
                if (!state.approvedSrsVersion) state.approvedSrsVersion = state.draftSrsVersion;
                $("architectureVersionStatus").textContent = state.approved ? `Draft available · Version ${state.currentVersion} remains approved` : `Draft available · prior Version ${state.currentVersion} approved for SRS ${state.approvedSrsVersion}`;
                $("architectureDocumentHint").textContent = state.approved ? `Editing the current draft. Approved Version ${state.currentVersion} remains immutable and available in Version History.` : `The immutable Version ${state.currentVersion} was approved for SRS ${state.approvedSrsVersion}. The current approved SRS is Version ${state.srsVersion}, so this older approval cannot unlock diagrams. The saved draft is based on SRS ${state.draftSrsVersion}.`;
                updateOverview();
                updateActions();
            }
            if (prior) select.value = prior;
        } catch (error) {
            message(`Architecture loaded. Version history is temporarily unavailable: ${error.message || "retry later"}`, "error");
        }
    }

    let initializationPromise = null;
    async function initialize() {
        if (initializationPromise) return initializationPromise;
        initializationPromise = initializeWorkspace();
        return initializationPromise;
    }

    async function initializeWorkspace() {
        setLoading("Initializing authentication", "Verifying your session and project access.");
        if (!api) return setFailure("error", "API client unavailable", "The shared API client could not initialize. Reload the page and retry.", { retry: true });
        let stage = "Authentication initialization";
        try {
            const user = await withTimeout(window.IntelliSEReady, 14_000, "Authentication initialization");
            if (!user) {
                const failure = classifyError(window.IntelliSEAuthError || { status: 401 }, "Authentication initialization");
                return setFailure(failure.kind, failure.title, failure.description, failure);
            }
            console.info("[Architecture] Authentication ready; current user verified.");
            stage = "Project loading";
            setLoading("Loading project", "Checking the requested project against your authenticated account.");
            const project = await withTimeout(window.IntelliSEProjectContextReady, 15_000, "Project loading");
            if (!project) {
                const failure = classifyError(window.IntelliSEProjectContextError || { code: "missing-project" }, "Project loading");
                return setFailure(failure.kind, failure.title, failure.description, failure);
            }
            state.project = project;
            console.info("[Architecture] Project context loaded and API ownership check passed.", { projectId: project.id });
            state.endpoint = `/api/projects/${encodeURIComponent(project.id)}/architecture`;
            const backUrl = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.dashboard, project.id);
            $("architectureReturnLink").href = backUrl;
            $("architectureLoadReturn").href = backUrl;
            document.querySelectorAll(".architecture-stage-nav a[data-stage]").forEach(link => {
                link.href = window.IntelliSERoutes.projectUrl(link.getAttribute("href"), project.id);
            });
            $("architectureSrsLink").href = window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.srs, project.id);
            stage = "Approved SRS retrieval";
            setLoading("Loading approved SRS", "Checking the current approved SRS version and saved architecture record.");
            const data = await api.request(state.endpoint, { timeoutMs: 15_000 });
            console.info("[Architecture] Architecture record and SRS approval state retrieved.", { projectId: project.id, srsApproved: Boolean(data?.srsApproved), srsVersion: data?.srsVersionNumber ?? null });
            renderData({ ...data, project: data.project || project });
            await loadVersions();
            if (state.hasApprovedVersion && !state.approved) message(`Approved Version ${state.currentVersion} is preserved for SRS ${state.approvedSrsVersion}. Current SRS Version ${state.srsVersion} needs its own architecture before System Diagrams can unlock.`, "working");
            console.info("[Architecture] Workspace ready.", { projectId: project.id });
        } catch (error) {
            console.error(`[Architecture] ${stage} failed.`, error);
            const failure = classifyError(error, stage);
            setFailure(failure.kind, failure.title, failure.description, failure);
        }
    }

    async function generateArchitecture() {
        if (!state.project || !state.srsApproved || state.busy) return;
        state.busy = true;
        updateActions();
        message("Generating a project-specific architecture from the approved SRS…", "working");
        setStatus("Generating architecture", "working");
        try {
            const data = await api.request(`${state.endpoint}/generate`, { method: "POST", body: "{}", timeoutMs: 270_000 });
            renderData({ srsApproved: true, srsVersionNumber: state.srsVersion, draft: data, project: state.project, isApproved: false });
            message("Architecture draft generated. Review the sections and save your changes.", "success");
        } catch (error) {
            message(error?.status === 409 ? "The approved SRS changed. Reload this page to verify the current source before generating." : error.message || "Architecture generation failed. Retry when the AI service is available.", "error");
        } finally { state.busy = false; updateActions(); }
    }

    async function saveDraft() {
        if (!state.project || !state.srsApproved || state.busy || !state.dirty || state.draftIsApproved || !state.editMode) return;
        state.busy = true;
        updateActions();
        message("Saving draft…", "working");
        try {
            const data = await api.request(`${state.endpoint}/draft`, { method: "PUT", body: JSON.stringify({ content: serializeDocument(), rowVersion: state.rowVersion }), timeoutMs: 20_000 });
            state.rowVersion = data.rowVersion;
            state.content = data.content;
            state.dirty = false;
            state.editSnapshot = state.sections.map(section => ({ ...section }));
            $("architectureVersionStatus").textContent = "Draft available";
            $("architectureUpdatedAt").textContent = data.updatedAtUtc ? new Date(data.updatedAtUtc).toLocaleString() : "Just saved";
            renderSections();
            message("Draft saved to this project.", "success");
        } catch (error) {
            message(error.message || "Could not save the architecture draft. Your current edits remain on screen.", "error");
        } finally { state.busy = false; updateActions(); }
    }

    async function approveArchitecture() {
        if (!state.project || !state.srsApproved || state.busy || state.confirming || state.draftIsApproved) return;
        if (!isValidForApproval()) {
            message("Complete all nine architecture sections with meaningful content before approval.", "error");
            return;
        }
        state.confirming = true;
        let confirmed = false;
        try {
            confirmed = await requestConfirmation("Approve this architecture?", "Approval creates an immutable version and unlocks System Diagrams for this project.", "Approve architecture");
        } finally {
            state.confirming = false;
        }
        if (!confirmed || state.busy || state.approved) return;
        state.busy = true;
        updateActions();
        message("Approving architecture…", "working");
        try {
            const data = await api.request(`${state.endpoint}/approve`, { method: "POST", body: JSON.stringify({ content: serializeDocument(), rowVersion: state.rowVersion }), timeoutMs: 20_000 });
            state.rowVersion = data.rowVersion;
            state.approved = true;
            state.draftIsApproved = true;
            state.currentVersion = data.versionNumber;
            state.content = data.content;
            state.dirty = false;
            state.readOnly = true;
            state.sections = parseDocument(data.content).map((section, index) => ({ ...section, description: sections[index][1] }));
            renderSections();
            $("architectureVersionStatus").textContent = `Approved · Version ${data.versionNumber}`;
            $("architectureUpdatedAt").textContent = data.approvedAtUtc ? new Date(data.approvedAtUtc).toLocaleString() : "Just approved";
            await loadVersions();
            message(`Architecture approved as Version ${data.versionNumber}. System Diagrams are now available.`, "success");
            const diagramLink = document.querySelector('.architecture-stage-nav a[data-stage="4"]');
            if (diagramLink) diagramLink.classList.add("architecture-stage-ready");
        } catch (error) {
            message(error.message || "Architecture approval failed. Your draft is still available.", "error");
        } finally { state.busy = false; updateActions(); }
    }

    async function viewVersion(version) {
        if (!version) {
            state.selectedVersion = null;
            state.readOnly = state.approved;
            try {
                const data = await api.request(state.endpoint, { timeoutMs: 12_000 });
                renderData({ ...data, project: data.project || state.project });
                message("");
            } catch (error) { message(error.message || "Unable to reload the current architecture.", "error"); }
            return;
        }
        try {
            const result = await api.request(`${state.endpoint}/versions/${encodeURIComponent(version)}`, { timeoutMs: 12_000 });
            renderData({ srsApproved: state.srsApproved, srsVersionNumber: result.srsVersionNumber, latestApprovedVersion: state.currentVersion, isApproved: state.approved, draftIsApproved: false, project: state.project }, { selectedVersion: Number(version), readOnly: true, content: result.content });
            message(`Viewing approved Version ${version}.`, "success");
        } catch (error) { message(error.message || "Unable to load this approved version.", "error"); }
    }

    function enterEditMode() {
        if (state.busy || state.readOnly || state.draftIsApproved || state.selectedVersion !== null) return;
        state.editSnapshot = state.sections.map(section => ({ ...section }));
        state.editMode = true;
        renderSections();
        updateActions();
        message("Edit mode. Your changes remain local until you save the draft.", "working");
    }

    function returnToViewMode() {
        if (state.busy) return;
        state.editMode = false;
        state.editSnapshot = null;
        renderSections();
        updateActions();
        message(state.dirty ? "Unsaved changes are still on this page. Save the draft or use Cancel edits to discard them." : "Viewing architecture documentation.", state.dirty ? "working" : "");
    }

    function cancelEdits() {
        if (state.busy) return;
        if (state.editSnapshot) state.sections = state.editSnapshot.map(section => ({ ...section }));
        state.editSnapshot = null;
        state.editMode = false;
        state.dirty = false;
        renderSections();
        updateActions();
        message("Edits canceled. The saved architecture content is unchanged.");
    }

    $("architectureRetry").addEventListener("click", () => location.reload());
    $("architectureGenerate").addEventListener("click", generateArchitecture);
    $("architectureRegenerate").addEventListener("click", async () => {
        if (state.confirming || state.busy) return;
        state.confirming = true;
        let confirmed = false;
        try {
            confirmed = await requestConfirmation("Regenerate architecture?", "A new generation replaces the current saved draft. Approved versions remain unchanged.", "Regenerate draft");
        } finally {
            state.confirming = false;
        }
        if (confirmed) await generateArchitecture();
    });
    $("architectureSave").addEventListener("click", saveDraft);
    $("architectureEdit").addEventListener("click", enterEditMode);
    $("architectureView").addEventListener("click", returnToViewMode);
    $("architectureCancel").addEventListener("click", cancelEdits);
    $("architectureApprove").addEventListener("click", approveArchitecture);
    $("architectureVersions").addEventListener("change", event => viewVersion(event.target.value));
    document.querySelectorAll(".architecture-stage-nav a[data-stage]").forEach(link => {
        link.addEventListener("click", event => {
            if (link.getAttribute("aria-disabled") === "true") event.preventDefault();
        });
    });

    initialize();
})();
