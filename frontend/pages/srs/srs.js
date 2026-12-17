window.IntelliSEProjectContextReady.then(async project => {
    const $ = id => document.getElementById(id);
    const api = window.IntelliSEApi;
    const id = project?.id;
    if (!id || !api) return;
    const endpoint = `/api/projects/${encodeURIComponent(id)}/srs`;
    const requestedRequirementsVersionId = Number(new URLSearchParams(location.search).get("requirementsVersionId")) || null;
    const state = { rowVersion: null, requirements: [], requirementsVersion: null, requirementsVersionId: null, approved: false, generating: false, saving: false, revision: 0, saveChain: Promise.resolve(), searchIndex: -1, versions: [] };
    const editor = $("srsEditor");
    const status = $("srsSaveStatus");
    const approvalMessage = $("srsApprovalMessage");
    const contentSection = $("srsDocumentSection");

    function setStatus(message, kind = "") { status.textContent = message; status.className = `save-status ${kind}`; }
    function message(text, kind = "") { approvalMessage.textContent = text; approvalMessage.className = `approval-message ${kind}`; }
    function setBusy(value) { state.generating = value; $("srsLoading").hidden = !value; $("generateSrsButton").disabled = value; $("regenerateSrsButton").disabled = value || !editor.value; }
    function updateDocumentUi() {
        $("srsDocumentStatus").textContent = state.approved ? "Approved" : "Draft";
        $("srsDocumentStatus").classList.toggle("approved", state.approved);
        $("srsVersionNumber").textContent = state.approved ? `Version ${state.approvedVersion || 1}` : `Draft · Requirements Version ${state.requirementsVersion || "—"}`;
        $("srsEditorMode").textContent = state.approved ? "Read only" : "Editable";
        editor.readOnly = state.approved;
        $("nextStageLink").hidden = !state.approved;
        $("saveSrsDraftButton").disabled = state.approved || !editor.value.trim() || state.saving;
        $("approveSrsButton").disabled = state.approved || !editor.value.trim() || state.saving;
        $("regenerateSrsButton").disabled = state.generating || state.saving;
        $("srsWordCount").textContent = `${editor.value.trim() ? editor.value.trim().split(/\s+/).length : 0} words`;
        $("srsEditorFooterStatus").textContent = state.approved ? "Approved versions are immutable." : "Changes save automatically. Drafts are stored in the project database.";
    }
    function updateCompatibilityCache(data) {
        const requirements = state.requirements || [];
        const snapshot = JSON.stringify(requirements);
        localStorage.setItem(`requirements_${id}`, snapshot);
        localStorage.setItem(`approvedRequirements_${id}`, snapshot);
        const draft = { content: data.content, requirements: snapshot, updatedAt: data.updatedAtUtc || new Date().toISOString() };
        localStorage.setItem(`srsDraft_${id}`, JSON.stringify(draft));
        if (state.approved) localStorage.setItem(`approvedSrs_${id}`, JSON.stringify({ content: data.content, requirements: snapshot, version: state.approvedVersion, approvedAt: data.approvedAtUtc }));
        else localStorage.removeItem(`approvedSrs_${id}`);
    }
    function showDocument(data) {
        editor.value = data.content || "";
        state.rowVersion = data.rowVersion || null;
        contentSection.hidden = !editor.value;
        $("srsGenerationSection").hidden = false;
        updateDocumentUi();
    }
    function approvedRequirementSummary(requirements) {
        $("srsFunctionalCount").textContent = requirements.filter(x => /^functional$/i.test(x.type)).length;
        $("srsNonFunctionalCount").textContent = requirements.filter(x => /non.?functional/i.test(x.type)).length;
    }
    async function load() {
        $("srsProjectName").textContent = project.name || project.projectName || "Project";
        $("srsProjectDescription").textContent = project.description || project.projectDescription || "";
        try {
            const result = await api.request(endpoint);
            if (result.project) {
                $("srsProjectName").textContent = result.project.name;
                $("srsProjectDescription").textContent = result.project.description;
            }
            state.requirements = result.requirements || [];
            state.requirementsVersion = result.requirementsVersionNumber;
            state.requirementsVersionId = result.requirementsVersionId;
            approvedRequirementSummary(state.requirements);
            const approved = Boolean(result.requirementsApproved);
            $("srsRequirementsStatus").textContent = approved ? `Requirements Approved · Version ${state.requirementsVersion}` : "Requirements Not Approved";
            $("srsRequirementsStatus").classList.toggle("approved", approved);
            $("srsLockedSection").hidden = approved;
            $("srsGenerationSection").hidden = !approved;
            $("srsError").hidden = true;
            if (!approved) { contentSection.hidden = true; return; }
            state.approved = Boolean(result.isApproved);
            state.approvedVersion = result.latestApprovedVersion;
            if (result.draft) {
                showDocument({ ...result.draft, content: result.draft.content });
                setStatus("Saved", "success");
                updateCompatibilityCache({ content: result.draft.content, updatedAtUtc: result.draft.updatedAtUtc });
            } else {
                contentSection.hidden = true;
                $("generateSrsButton").disabled = false;
            }
            updateDocumentUi();
            await loadVersions();
        } catch (error) {
            $("srsError").hidden = false;
            $("srsErrorMessage").textContent = error.message || "Unable to load the saved SRS.";
        }
    }
    async function generate() {
        if (state.generating) return;
        setBusy(true); $("srsError").hidden = true; message("");
        try {
            const generateUrl = requestedRequirementsVersionId
                ? `${endpoint}/generate?requirementsVersionId=${encodeURIComponent(requestedRequirementsVersionId)}`
                : `${endpoint}/generate`;
            const result = await api.request(generateUrl, { method: "POST", body: JSON.stringify({}) });
            state.approved = false; state.approvedVersion = null;
            state.requirementsVersion = result.requirementsVersionNumber;
            state.requirementsVersionId = result.requirementsVersionId;
            $("srsRequirementsStatus").textContent = `Requirements Approved · Version ${state.requirementsVersion}`;
            showDocument(result);
            updateCompatibilityCache(result);
            setStatus("Saved", "success");
        } catch (error) {
            $("srsError").hidden = false;
            $("srsErrorMessage").textContent = error.message || "Unable to generate the SRS.";
        } finally { setBusy(false); updateDocumentUi(); }
    }
    function persistDraft() {
        if (state.approved || !editor.value.trim()) return Promise.resolve(false);
        const revision = state.revision;
        const content = editor.value;
        state.saving = true; setStatus("Saving…"); updateDocumentUi();
        state.saveChain = state.saveChain.catch(() => {}).then(async () => {
            const result = await api.request(`${endpoint}/draft`, { method: "PUT", body: JSON.stringify({ content, rowVersion: state.rowVersion }) });
            state.rowVersion = result.rowVersion;
            if (revision === state.revision) {
                state.saving = false; setStatus("Saved", "success");
                updateCompatibilityCache({ content: result.content, updatedAtUtc: result.updatedAtUtc });
                updateDocumentUi();
            }
            return true;
        }).catch(error => {
            state.saving = false; setStatus("Save failed · " + (error.message || "Retry save"), "error"); updateDocumentUi(); return false;
        });
        return state.saveChain;
    }
    let saveTimer;
    editor.addEventListener("input", () => {
        state.revision++;
        state.approved = false;
        updateDocumentUi(); setStatus("Unsaved changes", "pending");
        clearTimeout(saveTimer); saveTimer = setTimeout(persistDraft, 750);
    });
    $("saveSrsDraftButton").addEventListener("click", async () => { clearTimeout(saveTimer); await persistDraft(); });
    $("generateSrsButton").addEventListener("click", generate);
    $("retrySrsButton").addEventListener("click", generate);
    $("regenerateSrsButton").addEventListener("click", () => { $("srsRegenerateConfirm").hidden = false; });
    $("cancelSrsRegenerationButton").addEventListener("click", () => { $("srsRegenerateConfirm").hidden = true; });
    $("confirmSrsRegenerationButton").addEventListener("click", () => { $("srsRegenerateConfirm").hidden = true; generate(); });
    $("approveSrsButton").addEventListener("click", () => { $("srsApprovalConfirm").hidden = false; message("Review the full document, then confirm approval below."); });
    $("cancelSrsApprovalButton").addEventListener("click", () => { $("srsApprovalConfirm").hidden = true; message(""); });
    $("confirmSrsApprovalButton").addEventListener("click", async () => {
        $("confirmSrsApprovalButton").disabled = true;
        try {
            clearTimeout(saveTimer);
            await state.saveChain;
            const result = await api.request(`${endpoint}/approve`, { method: "POST", body: JSON.stringify({ content: editor.value, rowVersion: state.rowVersion }) });
            state.approved = true; state.approvedVersion = result.versionNumber; state.rowVersion = result.rowVersion;
            updateCompatibilityCache({ ...result, updatedAtUtc: result.approvedAtUtc });
            $("srsApprovalConfirm").hidden = true; message(`SRS Version ${result.versionNumber} approved. The next workflow stage is now available.`, "success");
            updateDocumentUi(); await loadVersions();
        } catch (error) { message(error.message || "Unable to approve the SRS.", "error"); }
        finally { $("confirmSrsApprovalButton").disabled = false; }
    });
    $("srsSearch").addEventListener("input", () => {
        const query = $("srsSearch").value.trim();
        if (!query) { editor.focus(); return; }
        const match = editor.value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
        if (match < 0) { message("No matching text found."); return; }
        editor.focus(); editor.setSelectionRange(match, match + query.length); message("Match selected in document.", "success");
    });
    $("srsSectionSelect").addEventListener("change", () => {
        const heading = $("srsSectionSelect").value;
        if (!heading) return;
        const offset = editor.value.indexOf(heading);
        if (offset >= 0) { editor.focus(); editor.setSelectionRange(offset, offset + heading.length); editor.scrollTop = editor.value.slice(0, offset).split("\n").length * 22; }
    });
    $("srsVersionHistoryButton").addEventListener("click", async () => { $("srsHistoryPanel").hidden = false; await loadVersions(); });
    $("closeSrsHistoryButton").addEventListener("click", () => { $("srsHistoryPanel").hidden = true; $("srsVersionPreview").hidden = true; });
    async function loadVersions() {
        try {
            state.versions = await api.request(`${endpoint}/versions`);
            const list = $("srsVersionsList"); list.replaceChildren();
            if (!state.versions.length) { list.textContent = "No approved versions yet."; return; }
            for (const version of state.versions) {
                const card = document.createElement("article"); card.className = "srs-version-card";
                const heading = document.createElement("h3"); heading.textContent = `Version ${version.versionNumber}`;
                const detail = document.createElement("p"); detail.textContent = `Approved ${new Date(version.approvedAtUtc).toLocaleString()} · Requirements Version ${version.requirementsVersionNumber}`;
                const preview = document.createElement("button"); preview.type = "button"; preview.textContent = "Preview"; preview.className = "secondary-button";
                preview.addEventListener("click", async () => {
                    const saved = await api.request(`${endpoint}/versions/${version.versionNumber}`);
                    $("srsVersionPreviewTitle").textContent = `Version ${saved.versionNumber}`;
                    $("srsVersionPreviewContent").textContent = saved.content;
                    $("srsVersionPreview").hidden = false;
                    $("restoreSrsVersionButton").disabled = false;
                    $("restoreSrsVersionButton").onclick = async () => {
                        try {
                            const restored = await api.request(`${endpoint}/versions/${saved.versionNumber}/restore`, { method: "POST", body: JSON.stringify({}) });
                            state.approved = true; state.approvedVersion = restored.versionNumber; state.rowVersion = restored.rowVersion; showDocument(restored); updateCompatibilityCache(restored); message(`Restored as new approved Version ${restored.versionNumber}.`, "success"); $("srsVersionPreview").hidden = true; await loadVersions();
                        } catch (error) { message(error.message || "Unable to restore this version.", "error"); }
                    };
                });
                card.append(heading, detail, preview); list.append(card);
            }
        } catch (error) { $("srsVersionsList").textContent = error.message || "Unable to load version history."; }
    }
    $("closeSrsPreviewButton").addEventListener("click", () => { $("srsVersionPreview").hidden = true; });
    $("exportSrsPdfButton").addEventListener("click", () => window.print());
    $("exportSrsDocxButton").addEventListener("click", () => message("DOCX export is not available yet."));
    await load();
});
