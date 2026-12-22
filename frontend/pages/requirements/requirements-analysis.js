window.IntelliSEProjectContextReady.then(project => {
    if (!project) return;
    (() => {
    const byId = id => document.getElementById(id);
    const selected = (() => { try { return JSON.parse(localStorage.getItem("selectedIntelliSEProject") || "null"); } catch { return null; } })();
    const projectId = selected?.id;
    const listF = byId("functionalRequirementsList"), listN = byId("nonFunctionalRequirementsList");
    const dialog = byId("requirementDialog"), form = byId("requirementForm");
    let requirements = [], rounds = [], state = "RequirementsDraft", latestApprovedVersionId = null, editingId = null, busy = false, selectedCategory = "Functional";

    const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
    const endpoint = `/api/projects/${encodeURIComponent(projectId || "0")}/requirements`;
    const msg = (text, type = "") => { const el = byId("approvalMessage"); el.textContent = ""; el.hidden = true; if (type) window.IntelliSEFeedback?.showToast(text, type); };
    const busyState = (value, analyzing = false) => {
        busy = value;
        const loading = byId("analysisLoading"); if (loading) loading.hidden = !value;
        ["regenerateRequirementsButton", "approveRequirementsButton", "saveDraftButton", "submitAnswersButton"].forEach(id => { const el = byId(id); if (el) { el.disabled = value; el.setAttribute("aria-busy", String(value && analyzing && id === "regenerateRequirementsButton")); if (id === "regenerateRequirementsButton") el.textContent = value && analyzing ? "Analyzing…" : "Re-analyze Requirements"; } });
    };
    const setProjectInfo = result => {
        byId("analysisProjectName").textContent = result.projectName;
        byId("analysisProjectDescription").textContent = result.projectDescription;
        byId("analysisProjectDate").textContent = selected?.createdAt ? new Date(selected.createdAt).toLocaleDateString("en-US") : "-";
    };
    const isApproved = () => state === "RequirementsApproved";
    const matches = r => {
        const term = byId("requirementSearch").value.trim().toLowerCase();
        return !term || [r.requirementCode, r.description, r.source, r.rationale].join(" ").toLowerCase().includes(term);
    };
    function render() {
        const filtered = requirements.filter(matches);
        const card = r => `<article class="requirement-card"><div class="requirement-card-top"><span class="requirement-id" dir="ltr">${esc(r.requirementCode)}</span><span class="priority-badge ${r.priority === "Must" ? "must" : "should"}">${esc(r.priority)}</span></div><p class="requirement-description" dir="auto">${esc(r.description)}</p><div class="requirement-card-details"><span class="requirement-source"><strong>Source</strong>: <span data-user-content dir="auto">${esc(r.source)}</span></span><span class="requirement-type">${esc(r.type)}</span></div><div class="requirement-rationale"><strong>Rationale</strong>: <span data-user-content dir="auto">${esc(r.rationale)}</span></div><div class="requirement-card-footer"><div class="requirement-actions"><button type="button" class="edit-requirement" data-id="${r.id}">Edit</button><button type="button" class="delete-requirement delete-requirement-button" data-id="${r.id}">Delete</button></div></div></article>`;
        const functional = filtered.filter(r => r.type === "Functional"), nonfunctional = filtered.filter(r => r.type === "Non-Functional");
        byId("functionalCount").textContent = requirements.filter(r => r.type === "Functional").length;
        byId("nonFunctionalCount").textContent = requirements.filter(r => r.type === "Non-Functional").length;
        byId("functionalCardCount").textContent = byId("functionalCount").textContent;
        byId("nonFunctionalCardCount").textContent = byId("nonFunctionalCount").textContent;
        listF.innerHTML = functional.length ? functional.map(card).join("") : `<div class="requirements-empty-state"><h4>No Functional Requirements Yet</h4><p>Generated requirements will appear here.</p></div>`;
        listN.innerHTML = nonfunctional.length ? nonfunctional.map(card).join("") : `<div class="requirements-empty-state"><h4>No Non-Functional Requirements Yet</h4><p>Generated requirements will appear here.</p></div>`;
        document.querySelectorAll("[data-requirements-category]").forEach(button => {
            const active = button.dataset.requirementsCategory === selectedCategory;
            button.setAttribute("aria-pressed", String(active));
        });
        document.querySelectorAll("[data-requirements-panel]").forEach(panel => { panel.hidden = panel.dataset.requirementsPanel !== selectedCategory; });
        const functionalSelected = selectedCategory === "Functional";
        const categoryName = functionalSelected ? "Functional Requirements" : "Non-Functional Requirements";
        const categoryDescription = functionalSelected ? "Features and services that the system should provide." : "Quality attributes and system constraints.";
        const categoryCount = requirements.filter(r => r.type === selectedCategory).length;
        byId("selectedCategoryTitle").textContent = categoryName;
        byId("selectedCategoryDescription").textContent = categoryDescription;
        byId("selectedCategoryNumber").textContent = new Intl.NumberFormat("en").format(categoryCount);
        const status = byId("analysisProjectStatus");
        status.textContent = isApproved() ? "Approved" : requirements.length ? (state === "RequirementsPendingReview" ? "Pending Review" : "Draft") : "In Progress";
        byId("approveRequirementsButton").disabled = busy || !requirements.length || isApproved() || rounds.some(r => r.status === "PendingAnswers");
        byId("approveRequirementsButton").textContent = isApproved() ? "Requirements Approved" : "Approve Requirements";
        byId("regenerateRequirementsButton").disabled = busy || !projectId || rounds.some(r => r.status === "PendingAnswers") || isApproved();
        byId("saveDraftButton").disabled = busy || !requirements.length;
        document.querySelectorAll("#addFunctionalRequirementButton, #addNonFunctionalRequirementButton").forEach(b => b.disabled = busy || !projectId);
        byId("versionHistoryButton").disabled = !projectId;
        byId("saveStatus").textContent = isApproved() ? "Approved version saved" : requirements.length ? "Draft stored on server" : "";
        const continueToSrs = byId("continueToSrsButton");
        continueToSrs.hidden = !isApproved() || !latestApprovedVersionId;
        if (!continueToSrs.hidden) continueToSrs.href = `${window.IntelliSERoutes.projectUrl(window.IntelliSERoutes.srs, projectId)}&requirementsVersionId=${encodeURIComponent(latestApprovedVersionId)}`;
    }
    function renderRounds() {
        const pending = rounds.find(r => r.status === "PendingAnswers");
        const section = byId("clarificationSection"); section.hidden = !pending;
        if (!pending) return;
        byId("clarificationQuestionsList").innerHTML = pending.questions.map(q => `<div class="form-group"><label for="answer-${q.id}">${esc(q.question)}</label><p>${esc(q.reason)} · ${esc(q.relatedArea)}</p><textarea id="answer-${q.id}" data-question-id="${q.id}" rows="3" maxlength="4000" required>${esc(q.answer || "")}</textarea></div>`).join("");
    }
    function updateFrom(result) {
        requirements = result.requirements || []; rounds = result.clarificationRounds || []; state = result.workflowState || "RequirementsDraft"; latestApprovedVersionId = result.latestApprovedVersionId || null;
        const findings = result.analysisFindings || {};
        [["missingInformation", "missingCount", "missingRequirementsList"], ["ambiguousInformation", "ambiguousCount", "ambiguousRequirementsList"], ["conflictingInformation", "conflictingCount", "conflictingRequirementsList"]].forEach(([key, countId, listId]) => {
            const items = findings[key] || []; byId(countId).textContent = items.length; byId(listId).innerHTML = items.map(item => `<li>${esc(item)}</li>`).join("");
        });
        byId("analysisFindings").hidden = ![findings.missingInformation, findings.ambiguousInformation, findings.conflictingInformation].some(items => (items || []).length);
        setProjectInfo(result); render(); renderRounds();
    }
    async function load() {
        if (!projectId || !window.IntelliSEApi) { msg("Select a project from your dashboard to begin.", "error"); return; }
        busyState(true);
        try {
            let result = await window.IntelliSEApi.request(endpoint);
            updateFrom(result);
            if (!requirements.length && !rounds.length) await analyze();
        } catch (error) { msg(error.message, "error"); }
        finally { busyState(false); }
    }
    async function analyze() {
        busyState(true, true);
        try { const result = await window.IntelliSEApi.request(`${endpoint}/analyze`, { method: "POST", body: "{}" }); updateFrom(result); msg(rounds.some(r => r.status === "PendingAnswers") ? "Answer these questions so IntelliSE can refine the analysis." : "Analysis is ready for review.", "success"); }
        catch (error) { msg(error.message, "error"); try { await refresh(); } catch {} }
        finally { busyState(false); }
    }
    function openEditor(type, row = null) {
        editingId = row?.id ?? null; form.reset();
        byId("requirementDialogTitle").textContent = row ? "Edit Requirement" : "Add Requirement";
        byId("requirementId").value = row?.requirementCode || "";
        byId("requirementDescription").value = row?.description || "";
        byId("requirementType").value = row?.type || type;
        byId("requirementPriority").value = row?.priority || "Must";
        byId("requirementSource").value = row?.source || "User";
        byId("requirementRationale").value = row?.rationale || "";
        dialog.showModal();
    }
    document.addEventListener("click", async event => {
        const edit = event.target.closest(".edit-requirement"), del = event.target.closest(".delete-requirement");
        if (edit) openEditor(null, requirements.find(r => r.id === Number(edit.dataset.id)));
        if (del && await window.IntelliSEFeedback.confirmInline("Delete this draft requirement? This removes it from the current draft.", { acceptText: "Delete", danger: true })) {
            try { await window.IntelliSEApi.request(`${endpoint}/${del.dataset.id}`, { method: "DELETE" }); await refresh(); }
            catch (error) { msg(error.message, "error"); }
        }
    });
    async function refresh() { const result = await window.IntelliSEApi.request(endpoint); updateFrom(result); }
    document.querySelectorAll("[data-requirements-category]").forEach(button => button.addEventListener("click", () => {
        selectedCategory = button.dataset.requirementsCategory;
        render();
    }));
    byId("addFunctionalRequirementButton").addEventListener("click", () => openEditor("Functional"));
    byId("addNonFunctionalRequirementButton").addEventListener("click", () => openEditor("Non-Functional"));
    byId("cancelRequirementButton").addEventListener("click", () => dialog.close());
    form.addEventListener("submit", async event => {
        event.preventDefault();
        const body = { description: byId("requirementDescription").value.trim(), type: byId("requirementType").value, priority: byId("requirementPriority").value, source: byId("requirementSource").value.trim(), rationale: byId("requirementRationale").value.trim() };
        try { await window.IntelliSEApi.request(editingId ? `${endpoint}/${editingId}` : endpoint, { method: editingId ? "PUT" : "POST", body: JSON.stringify(body) }); dialog.close(); await refresh(); msg("Draft requirement saved.", "success"); }
        catch (error) { msg(error.message, "error"); }
    });
    byId("regenerateRequirementsButton").addEventListener("click", analyze);
    byId("requirementSearch").addEventListener("input", render);
    byId("saveDraftButton").addEventListener("click", async () => {
        try { const result = await window.IntelliSEApi.request(`${endpoint}/save`, { method: "POST", body: "{}" }); updateFrom(result); msg("Draft saved.", "success"); }
        catch (error) { msg(error.message, "error"); }
    });
    byId("clarificationForm").addEventListener("submit", async event => {
        event.preventDefault(); const pending = rounds.find(r => r.status === "PendingAnswers"); if (!pending) return;
        const answers = [...event.currentTarget.querySelectorAll("[data-question-id]")].map(el => ({ questionId: Number(el.dataset.questionId), answer: el.value.trim() }));
        if (answers.some(a => !a.answer)) { msg("Please answer every clarification question.", "error"); return; }
        busyState(true);
        try { const result = await window.IntelliSEApi.request(`${endpoint}/clarification-rounds/${pending.id}/answers`, { method: "POST", body: JSON.stringify({ answers }) }); updateFrom(result); msg("Answers saved and analysis updated.", "success"); }
        catch (error) { msg(error.message, "error"); try { await refresh(); } catch {} }
        finally { busyState(false); }
    });
    byId("approveRequirementsButton").addEventListener("click", async () => {
        if (!await window.IntelliSEFeedback.confirmInline("Approve this requirements version? Later edits will create a new draft.", { acceptText: "Approve" })) return;
        busyState(true);
        try { await window.IntelliSEApi.request(`${endpoint}/approve`, { method: "POST", body: "{}" }); await refresh(); msg("Requirements approved and versioned.", "success"); }
        catch (error) { msg(error.message, "error"); }
        finally { busyState(false); }
    });
    byId("versionHistoryButton").addEventListener("click", async () => {
        try { const versions = await window.IntelliSEApi.request(`${endpoint}/versions`); if (!versions.length) { window.IntelliSEFeedback.showToast("No approved versions yet.", "info"); return; } msg(versions.map(v => `Version ${v.versionNumber} · Approved: ${new Date(v.approvedAtUtc).toLocaleString("en-US")}`).join("  |  "), "info"); }
        catch (error) { msg(error.message, "error"); }
    });
    load();
    })();
});
