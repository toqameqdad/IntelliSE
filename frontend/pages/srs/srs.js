window.IntelliSEProjectContextReady.then(async project => {
    const $ = id => document.getElementById(id);
    const api = window.IntelliSEApi;
    const id = project?.id;
    if (!id || !api) return;
    const endpoint = `/api/projects/${encodeURIComponent(id)}/srs`;
    const requestedRequirementsVersionId = Number(new URLSearchParams(location.search).get("requirementsVersionId")) || null;
    const state = { rowVersion: null, requirements: [], requirementsVersion: null, requirementsVersionId: null, approved: false, generating: false, saving: false, revision: 0, saveChain: Promise.resolve(), searchIndex: -1, versions: [], viewMode: "preview" };
    const editor = $("srsEditor");
    const status = $("srsSaveStatus");
    const approvalMessage = $("srsApprovalMessage");
    const contentSection = $("srsDocumentSection");

    function escapeHtml(value) {
        return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
    }
    function renderInline(value) {
        return escapeHtml(value).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/__(.+?)__/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>").replace(/`([^`]+)`/g, "<code>$1</code>");
    }
    function renderMarkdown(markdown) {
        const lines = (markdown || "").replace(/\r\n?/g, "\n").split("\n");
        const blocks = [];
        let paragraph = [], list = null, table = [];
        const flushParagraph = () => { if (paragraph.length) blocks.push(`<p>${renderInline(paragraph.join(" "))}</p>`); paragraph = []; };
        const flushList = () => { if (list) blocks.push(`<${list.type}>${list.items.map(item => `<li>${renderInline(item)}</li>`).join("")}</${list.type}>`); list = null; };
        const flushTable = () => {
            if (table.length) {
                const rows = table.filter(row => !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(row));
                const cells = row => row.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
                const head = cells(rows.shift() || "");
                const body = rows.map(row => `<tr>${cells(row).map(cell => `<td>${renderInline(cell)}</td>`).join("")}</tr>`).join("");
                blocks.push(`<table><thead><tr>${head.map(cell => `<th scope="col">${renderInline(cell)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`);
            }
            table = [];
        };
        for (const line of lines) {
            const trimmed = line.trim();
            const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
            const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
            const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
            if (trimmed.includes("|") && /^\|?.+\|.+\|?$/.test(trimmed)) { flushParagraph(); flushList(); table.push(trimmed); continue; }
            flushTable();
            if (heading) { flushParagraph(); flushList(); const level = heading[1].length; blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`); }
            else if (/^(---+|\*\*\*+|___+)$/.test(trimmed)) { flushParagraph(); flushList(); blocks.push("<hr>"); }
            else if (bullet || numbered) {
                flushParagraph(); const type = bullet ? "ul" : "ol"; const item = (bullet || numbered)[1];
                if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
                list.items.push(item);
            } else if (!trimmed) { flushParagraph(); flushList(); }
            else { flushList(); paragraph.push(trimmed); }
        }
        flushTable(); flushParagraph(); flushList();
        return blocks.join("\n");
    }
    function renderPreview() { $("srsPreviewPanel").innerHTML = renderMarkdown(editor.value); }
    function setViewMode(mode) {
        state.viewMode = mode;
        const preview = mode === "preview";
        $("srsPreviewPanel").hidden = !preview;
        editor.hidden = preview;
        $("srsPreviewModeButton").classList.toggle("is-active", preview);
        $("srsEditModeButton").classList.toggle("is-active", !preview);
        $("srsPreviewModeButton").setAttribute("aria-selected", String(preview));
        $("srsEditModeButton").setAttribute("aria-selected", String(!preview));
        if (!preview && !state.approved) editor.focus();
    }

    function setStatus(message, kind = "") { status.textContent = message; status.className = `save-status ${kind}`; }
    function message(text, kind = "") { approvalMessage.textContent = text; approvalMessage.className = `approval-message ${kind}`; }
    function setBusy(value) { state.generating = value; $("srsLoading").hidden = !value; $("generateSrsButton").disabled = value; $("regenerateSrsButton").disabled = value || !editor.value; }
    function updateDocumentUi() {
        $("srsDocumentStatus").textContent = state.approved ? "Approved" : "Draft";
        $("srsDocumentStatus").classList.toggle("approved", state.approved);
        $("srsVersionNumber").textContent = state.approved ? `Version ${state.approvedVersion || 1}` : `Draft · Requirements Version ${state.requirementsVersion || "—"}`;
        $("srsEditorMode").textContent = state.approved ? "Read only" : "Editable";
        editor.readOnly = state.approved;
        $("srsEditModeButton").disabled = state.approved;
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
        renderPreview();
        setViewMode("preview");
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
    function persistDraft(manual = false) {
        if (state.approved || !editor.value.trim()) return Promise.resolve(false);
        if (state.saving) {
            const requestedRevision = state.revision;
            return state.saveChain.then(saved => {
                if (!saved) return false;
                if (manual && requestedRevision !== state.revision) return persistDraft(true);
                if (manual) window.IntelliSEFeedback?.showToast("SRS draft saved successfully.", "success");
                return true;
            });
        }
        const revision = state.revision;
        const content = editor.value;
        state.saving = true; setStatus("Saving…"); updateDocumentUi();
        state.saveChain = state.saveChain.catch(() => {}).then(async () => {
            const result = await api.request(`${endpoint}/draft`, { method: "PUT", body: JSON.stringify({ content, rowVersion: state.rowVersion }) });
            state.rowVersion = result.rowVersion;
            if (revision === state.revision) {
                setStatus("Saved", "success");
                updateCompatibilityCache({ content: result.content, updatedAtUtc: result.updatedAtUtc });
            }
            state.saving = false; updateDocumentUi();
            if (manual) window.IntelliSEFeedback?.showToast("SRS draft saved successfully.", "success");
            return true;
        }).catch(error => {
            state.saving = false; setStatus("Save failed · " + (error.message || "Retry save"), "error"); updateDocumentUi();
            window.IntelliSEFeedback?.showToast(error.message || "Unable to save the SRS draft.", "error"); return false;
        });
        return state.saveChain;
    }
    let saveTimer;
    editor.addEventListener("input", () => {
        state.revision++;
        if (state.approved) return;
        renderPreview();
        updateDocumentUi(); setStatus("Unsaved changes", "pending");
        clearTimeout(saveTimer); saveTimer = setTimeout(persistDraft, 750);
    });
    $("saveSrsDraftButton").addEventListener("click", async () => { clearTimeout(saveTimer); await persistDraft(true); });
    $("srsPreviewModeButton").addEventListener("click", () => { renderPreview(); setViewMode("preview"); });
    $("srsEditModeButton").addEventListener("click", () => setViewMode("edit"));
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
        if (!query) { if (state.viewMode === "edit") editor.focus(); return; }
        if (state.viewMode === "preview") {
            const panel = $("srsPreviewPanel");
            const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
            const target = query.toLocaleLowerCase(); let found = null;
            while (walker.nextNode()) { const offset = walker.currentNode.textContent.toLocaleLowerCase().indexOf(target); if (offset >= 0) { found = walker.currentNode.parentElement; break; } }
            if (!found) { message("No matching text found."); return; }
            found.scrollIntoView({ block: "center", behavior: "smooth" }); message("Match found in document.", "success"); return;
        }
        const match = editor.value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
        if (match < 0) { message("No matching text found."); return; }
        editor.focus(); editor.setSelectionRange(match, match + query.length); message("Match selected in document.", "success");
    });
    $("srsSectionSelect").addEventListener("change", () => {
        const heading = $("srsSectionSelect").value;
        if (!heading) return;
        const offset = editor.value.indexOf(heading);
        if (offset >= 0 && state.viewMode === "edit") { editor.focus(); editor.setSelectionRange(offset, offset + heading.length); editor.scrollTop = editor.value.slice(0, offset).split("\n").length * 22; }
        else if (state.viewMode === "preview") {
            const target = [...$("srsPreviewPanel").querySelectorAll("h1,h2,h3,h4,h5,h6")].find(item => item.textContent.includes(heading));
            target?.scrollIntoView({ block: "start", behavior: "smooth" });
        }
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
    async function exportFile(format) {
        const isPdf = format === "pdf";
        const button = $(isPdf ? "exportSrsPdfButton" : "exportSrsDocxButton");
        if (button.disabled) return;
        const label = button.querySelector("strong");
        const originalLabel = label?.textContent || (isPdf ? "Export PDF" : "Export Word");
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        if (label) label.textContent = isPdf ? "Preparing PDF�" : "Preparing Word�";
        try {
            clearTimeout(saveTimer);
            if (!state.approved && !await persistDraft()) return;
            const versionQuery = state.approved && state.approvedVersion
                ? `?versionNumber=${encodeURIComponent(state.approvedVersion)}`
                : "";
            const mime = isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            const exportUrl = `${api.baseUrl}${endpoint}/export/${format}${versionQuery}`;
            const response = await fetch(exportUrl, {
                method: "GET",
                credentials: "include",
                headers: { Accept: mime }
            });
            if (!response.ok) {
                let detail = `Unable to export the SRS ${isPdf ? "PDF" : "Word document"}.`;
                try { const body = await response.json(); detail = body.message || body.title || detail; } catch {}
                throw new Error(detail);
            }
            if (!response.headers.get("content-type")?.includes(mime)) {
                throw new Error(`The SRS export response was not a ${isPdf ? "PDF" : "Word document"}.`);
            }
            const blob = await response.blob();
            if (!blob.size) throw new Error(`The SRS ${isPdf ? "PDF" : "Word document"} export was empty.`);
            const disposition = response.headers.get("content-disposition") || "";
            const filename = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
            const safeProjectName = ($("srsProjectName").textContent || "Project").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "") || "Project";
            const fallbackName = `${safeProjectName}-SRS-${state.approved && state.approvedVersion ? `v${state.approvedVersion}` : "Draft"}.${isPdf ? "pdf" : "docx"}`;
            const downloadName = filename ? decodeURIComponent(filename[1] || filename[2]) : fallbackName;
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a"); link.href = url; link.download = downloadName;
            document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            if (isPdf) window.IntelliSEFeedback?.showToast("SRS PDF downloaded successfully.", "success");
        } catch (error) {
            window.IntelliSEFeedback?.showToast(error.message || `Unable to export the SRS ${isPdf ? "PDF" : "Word document"}.`, "error");
        } finally {
            button.disabled = false;
            button.removeAttribute("aria-busy");
            if (label) label.textContent = originalLabel;
        }
    }
    const exportDocx = () => exportFile("docx");
    const exportPdf = () => exportFile("pdf");
    $("exportSrsPdfButton").addEventListener("click", exportPdf);
    $("exportSrsDocxButton").addEventListener("click", exportDocx);
    await load();
});
