(() => {
    const api = window.IntelliSEApi;
    const $ = id => document.getElementById(id);
    const stored = key => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
    const dateLabel = value => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleDateString() : "Date not recorded";
    const projectName = p => p.name || p.projectName || "Untitled project";
    const setState = (target, text, error = false) => { target.textContent = text; target.classList.toggle("is-error", error); };
    let records = [];
    const changesCard = document.getElementById("changesCard");
    if (changesCard) changesCard.hidden = true;
    function render() {
        const q = $("approvalSearch").value.trim().toLowerCase(), project = $("approvalProject").value, stage = $("approvalStage").value, status = $("approvalStatus").value;
        const filtered = records.filter(r => (!q || `${r.projectName} ${r.stage}`.toLowerCase().includes(q)) && (!project || String(r.projectId) === project) && (!stage || r.stage === stage) && (!status || r.status === status));
        $("approvalsRows").replaceChildren();
        filtered.forEach(r => {
            const tr = document.createElement("tr");
            [["Project", r.projectName], ["Stage", r.stage], ["Version", r.version || "—"]].forEach(([label, value]) => {
                const td = document.createElement("td");
                td.dataset.label = label;
                td.textContent = value;
                tr.append(td);
            });
            const state = document.createElement("td"), badge = document.createElement("span");
            state.dataset.label = "Status";
            badge.className = `center-status ${r.status.toLowerCase().replaceAll(" ", "-")}`;
            badge.textContent = r.status;
            state.append(badge);
            tr.append(state);
            const updated = document.createElement("td");
            updated.dataset.label = "Updated";
            updated.textContent = dateLabel(r.updated);
            tr.append(updated);
            const action = document.createElement("td"), link = document.createElement("a");
            action.dataset.label = "Action";
            link.className = "center-action secondary";
            try { link.href = window.IntelliSERoutes.projectUrl(r.url, r.projectId); }
            catch { return; }
            link.textContent = r.status === "Approved" ? "Review" : "Continue review";
            action.append(link);
            tr.append(action);
            $("approvalsRows").append(tr);
        });
        $("approvalsTable").hidden = !filtered.length; $("approvalsState").hidden = Boolean(filtered.length); if (!filtered.length) setState($("approvalsState"), records.length ? "No approvals match these filters." : "No approval work is available yet. As projects reach review stages, they will appear here.");
    }
    async function load() {
        try {
            const projects = await api.request("/api/projects"); if (!Array.isArray(projects)) throw new Error("Projects could not be read.");
            const results = await Promise.all(projects.map(async p => {
                const id=String(p.id), base=`/api/projects/${encodeURIComponent(id)}`, name=projectName(p), rows=[];
                const [req,srs,arch] = await Promise.allSettled([api.request(`${base}/requirements`),api.request(`${base}/srs`),api.request(`${base}/architecture`)]);
                if(req.status==="fulfilled"){const d=req.value, approved=Boolean(d.requirementsApproved), hasDraft=Array.isArray(d.requirements)&&d.requirements.length>0; if(approved||hasDraft)rows.push({projectId:id,projectName:name,stage:"Requirements",version:approved?(d.latestApprovedVersion?`v${d.latestApprovedVersion}`:"Approved"):"Draft",status:approved?"Approved":"Pending",updated:d.approvedAtUtc||p.updatedAtUtc,url:window.IntelliSERoutes.requirements});}
                if(srs.status==="fulfilled"){const d=srs.value,approved=Boolean(d.isApproved),exists=Boolean(d.draft?.content);if(approved||exists)rows.push({projectId:id,projectName:name,stage:"SRS",version:approved?(d.latestApprovedVersion?`v${d.latestApprovedVersion}`:"Approved"):"Draft",status:approved?"Approved":"Pending",updated:d.approvedAtUtc||p.updatedAtUtc,url:window.IntelliSERoutes.srs});}
                if(arch.status==="fulfilled"){const d=arch.value,approved=Boolean(d.draftIsApproved),exists=Boolean(d.draft?.content||d.content||d.hasApprovedVersion);if(approved||exists)rows.push({projectId:id,projectName:name,stage:"Architecture",version:approved?(d.latestApprovedVersion?`v${d.latestApprovedVersion}`:"Approved"):"Draft",status:approved?"Approved":"Pending",updated:d.approvedArchitecture?.approvedAtUtc||p.updatedAtUtc,url:window.IntelliSERoutes.architecture});}
                const localStages=[{stage:"Diagrams",page:window.IntelliSERoutes.diagrams,keys:["context","useCase","activity","object"],key:`approvedDiagram_${id}_`},{stage:"Development Methodology",page:window.IntelliSERoutes.methodology,key:`approvedMethodology_${id}`,draftKey:`methodologyDraft_${id}`},{stage:"SDLC",page:window.IntelliSERoutes.sdlc,key:`approvedSdlc_${id}`,draftKey:`sdlcDraft_${id}`}];
                for(const s of localStages){if(s.keys){const approved=s.keys.map(k=>({key:k,record:stored(`${s.key}${k}`),draft:stored(`diagramDraft_${id}_${k}`)})).filter(x=>x.record);const changed=approved.some(x=>x.draft&&JSON.stringify(x.record.data)!==JSON.stringify(x.draft.data));if(approved.length)rows.push({projectId:id,projectName:name,stage:s.stage,version:changed?`${approved.length} approved · newer draft`:`${approved.length} approved`,status:changed?"Pending":"Approved",updated:approved.map(x=>x.draft?.updatedAt||x.record.approvedAt).filter(Boolean).sort().at(-1)||null,url:s.page});}else{const approved=stored(s.key),draft=stored(s.draftKey),changed=Boolean(approved&&draft&&JSON.stringify(approved.data)!==JSON.stringify(draft.data)); if(approved)rows.push({projectId:id,projectName:name,stage:s.stage,version:changed?`v${approved.version||1} · newer draft`:approved.version?`v${approved.version}`:"Approved",status:changed?"Pending":"Approved",updated:draft?.updatedAt||approved.approvedAt||null,url:s.page}); else if(draft)rows.push({projectId:id,projectName:name,stage:s.stage,version:"Draft",status:"Pending",updated:draft.updatedAt||null,url:s.page});}}
                return rows;
            }));
            records=results.flat(); $("pendingCount").textContent=records.filter(x=>x.status==="Pending").length; $("approvedCount").textContent=records.filter(x=>x.status==="Approved").length; $("changesCount").textContent=records.filter(x=>x.status==="Changes Required").length; $("approvalSummary").textContent=`${projects.length} project${projects.length===1?"":"s"} checked · browser-stored stages reflect this browser only.`;
            const projectSelect=$("approvalProject"); projects.forEach(p=>{const o=document.createElement("option");o.value=p.id;o.textContent=projectName(p);projectSelect.append(o);}); [...new Set(records.map(r=>r.stage))].forEach(s=>{const o=document.createElement("option");o.value=s;o.textContent=s;$("approvalStage").append(o);}); setState($("approvalsState"),""); render();
        } catch(e){ setState($("approvalsState"),e.message||"Approvals could not be loaded. Retry the page.",true); $("approvalSummary").textContent="Could not load approval information."; }
    }
    ["approvalSearch","approvalProject","approvalStage","approvalStatus"].forEach(id=>$(id).addEventListener("input",render)); load();
})();
