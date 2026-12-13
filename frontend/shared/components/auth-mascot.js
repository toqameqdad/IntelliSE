(() => {
    const visual = document.querySelector(".auth-visual");
    if (!visual) return;

    // One SVG source is used for the hero mascot and all three explanatory
    // miniatures. Its peak and flag stay identical; only the eyes/hands vary.
    let mascotId = 0;
    const mascotSvg = (state, extraClass = "") => {
        const id = `mascot-${++mascotId}`;
        return `
        <svg class="mountain-mascot ${extraClass}" viewBox="0 0 120 132" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id="${id}-snow" x1=".25" y1="0" x2=".78" y2="1"><stop stop-color="#fffaff"/><stop offset=".48" stop-color="#ead7ff"/><stop offset="1" stop-color="#bd91ed"/></linearGradient>
                <linearGradient id="${id}-slope" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d5a8fa"/><stop offset=".55" stop-color="#9b63d4"/><stop offset="1" stop-color="#7041af"/></linearGradient>
                <linearGradient id="${id}-flag" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ec8dff"/><stop offset="1" stop-color="#9b36de"/></linearGradient>
                <linearGradient id="${id}-hand" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffaff"/><stop offset=".55" stop-color="#f5efff"/><stop offset="1" stop-color="#ded0f3"/></linearGradient>
                <filter id="${id}-glow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="3"/></filter>
            </defs>
            <ellipse cx="61" cy="121" rx="43" ry="7" fill="#a442dc" opacity=".28" filter="url(#${id}-glow)"/>
            <path class="mascot-peak" d="M8 120 48 54 58 35Q61 29 65 37L77 58 111 120Q62 132 8 120Z" fill="url(#${id}-slope)" stroke="#f8eaff" stroke-width="2"/>
            <path class="mascot-peak" d="m38 72 20-37q3-6 7 2l19 37-13-8-8 10-8-10-9 8-5-7z" fill="url(#${id}-snow)"/>
            <g class="mascot-flag"><path d="M60 36V8" fill="none" stroke="#8d35d1" stroke-width="3" stroke-linecap="round"/><path d="M62 9q15 2 27-3l-4 12q-11 6-23 0z" fill="url(#${id}-flag)" stroke="#f4dfff" stroke-width="1"/></g>
            <path class="mascot-brow" d="M37 77q8-5 14-1m18 0q7-4 14 1"/>
            <g class="mascot-eyes ${state === "closed" ? "eyes-closed" : ""}">
                <ellipse class="mascot-eye-white" cx="45" cy="89" rx="8" ry="10"/><ellipse class="mascot-eye-white" cx="75" cy="89" rx="8" ry="10"/>
                <ellipse class="mascot-pupil" cx="47" cy="90" rx="3.2" ry="5"/><ellipse class="mascot-pupil" cx="77" cy="90" rx="3.2" ry="5"/>
                <path class="mascot-closed-eye" d="M37 91q8-7 16 0m14 0q8-7 16 0"/>
            </g>
            <g class="mascot-blush" aria-hidden="true"><path d="m30 99 3 2m2-4 3 2m2-4 3 2m42 2 3-2m2 4 3-2m2 4 3-2"/></g>
            <path class="mascot-smile" d="M53 107q7 6 14 0"/>
            <g class="mascot-hands" aria-hidden="true">
                <g class="mascot-hand mascot-hand-left">
                    <path class="mascot-hand-shape" fill="url(#${id}-hand)" d="M9 120q12-4 21-13l8-9q2-3 0-6l-5-8q-2-3 1-5 3-2 5 1l6 8-5-9q-2-4 2-6 4-1 6 3l6 10-4-9q-2-4 2-6 4-1 6 3l6 11-4-8q-2-4 2-6 4-1 6 3l4 11-2 10q-1 6-6 10-5 5-12 7l-4 9z"/>
                    <path class="mascot-hand-highlight" d="M15 117q11-5 20-14l5-6q3-4 1-7l-4-6m9 3-4-8m12 6-4-9m12 10-3-7"/>
                    <path class="mascot-finger-line" d="m42 87 3 4m8-7 4 6m8-5 3 6"/>
                    <path class="mascot-palm-line" d="M39 96q5 3 9 1m-3 6q5 2 9 0"/>
                </g>
                <g class="mascot-hand mascot-hand-right">
                    <g transform="translate(120 0) scale(-1 1)">
                        <path class="mascot-hand-shape" fill="url(#${id}-hand)" d="M9 120q12-4 21-13l8-9q2-3 0-6l-5-8q-2-3 1-5 3-2 5 1l6 8-5-9q-2-4 2-6 4-1 6 3l6 10-4-9q-2-4 2-6 4-1 6 3l6 11-4-8q-2-4 2-6 4-1 6 3l4 11-2 10q-1 6-6 10-5 5-12 7l-4 9z"/>
                        <path class="mascot-hand-highlight" d="M15 117q11-5 20-14l5-6q3-4 1-7l-4-6m9 3-4-8m12 6-4-9m8 10-3-7"/>
                        <path class="mascot-finger-line" d="m42 87 3 4m8-7 4 6m8-5 3 6"/>
                        <path class="mascot-palm-line" d="M39 96q5 3 9 1m-3 6q5 2 9 0"/>
                    </g>
                </g>
            </g>
        </svg>`;
    };

    const hero = visual.querySelector(".auth-mascot-slot");
    if (hero) hero.innerHTML = mascotSvg("open", "auth-mountain-mascot");

    const demo = visual.querySelector(".privacy-demo");
    if (demo) {
        demo.innerHTML = `
            <div class="demo-state"><i class="demo-mascot" data-state="open">${mascotSvg("open")}</i><span>Before typing</span></div>
            <b aria-hidden="true">➜</b>
            <div class="demo-state"><i class="demo-mascot" data-state="closed">${mascotSvg("closed")}</i><span>Typing password<br>(eyes closed)</span></div>
            <b aria-hidden="true">➜</b>
            <div class="demo-state"><i class="demo-mascot" data-state="covered">${mascotSvg("open")}</i><span>Show password<br>(hands over eyes)</span></div>`;
    }

    const passwordFields = [...document.querySelectorAll('#password, #confirmPassword, input[data-mascot-password]')];
    const toggles = [...document.querySelectorAll(".password-toggle")];

    const syncState = () => {
        const visible = passwordFields.some(field => field.type === "text" && field.value.length > 0);
        const entered = passwordFields.some(field => field.value.length > 0);
        visual.classList.toggle("is-private", !visible && entered);
        visual.classList.toggle("is-privacy-reacting", entered);
        visual.classList.toggle("is-showing-password", visible);
        visual.dataset.mascotState = visible ? "covered" : entered ? "closed" : "open";
    };

    document.getElementById("email")?.addEventListener("focus", () => visual.classList.add("is-email-focused"));
    document.getElementById("email")?.addEventListener("blur", () => visual.classList.remove("is-email-focused"));
    passwordFields.forEach(field => {
        field.addEventListener("focus", () => visual.classList.remove("is-email-focused"));
        field.addEventListener("input", syncState);
        field.addEventListener("change", syncState);
    });
    toggles.forEach(toggle => toggle.addEventListener("click", () => {
        const fieldId = toggle.id === "toggleConfirmPassword" ? "confirmPassword" : "password";
        const field = document.getElementById(fieldId);
        if (!field) return;
        const showing = field.type === "password";
        field.type = showing ? "text" : "password";
        toggle.setAttribute("aria-pressed", String(showing));
        const label = `${showing ? "Hide" : "Show"}${fieldId === "confirmPassword" ? " confirm password" : " password"}`;
        toggle.setAttribute("aria-label", label);
        toggle.querySelector(".visually-hidden")?.replaceChildren(label);
        syncState();
    }));
    syncState();
})();
