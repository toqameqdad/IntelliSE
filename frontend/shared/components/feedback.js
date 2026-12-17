(() => {
    const icons = {
        error: "!",
        warning: "!",
        success: "✓",
        info: "i"
    };

    function showForm(elementOrId, message, type = "error") {
        const element = typeof elementOrId === "string"
            ? document.getElementById(elementOrId)
            : elementOrId;
        if (!element) return;
        const safeType = Object.prototype.hasOwnProperty.call(icons, type) ? type : "info";
        element.replaceChildren();
        element.className = `intellise-alert intellise-alert--${safeType}`;
        element.setAttribute("role", safeType === "error" ? "alert" : "status");
        element.setAttribute("aria-live", safeType === "error" ? "assertive" : "polite");
        const icon = document.createElement("span");
        icon.className = "intellise-alert__icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = icons[safeType];
        const text = document.createElement("span");
        text.textContent = message;
        element.append(icon, text);
        element.hidden = false;
    }

    function clearForm(elementOrId) {
        const element = typeof elementOrId === "string"
            ? document.getElementById(elementOrId)
            : elementOrId;
        if (!element) return;
        element.hidden = true;
        element.replaceChildren();
    }

    function showField(input, messageElement, message) {
        input.setAttribute("aria-invalid", "true");
        messageElement.textContent = message;
        messageElement.hidden = false;
        input.classList.add("is-invalid");
    }

    function clearField(input, messageElement) {
        input.setAttribute("aria-invalid", "false");
        input.classList.remove("is-invalid");
        messageElement.textContent = "";
        messageElement.hidden = true;
    }

    function showToast(message, type = "error") {
        let region = document.getElementById("globalFeedbackRegion");
        if (!region) {
            region = document.createElement("div");
            region.id = "globalFeedbackRegion";
            region.className = "intellise-toast-region";
            region.setAttribute("aria-live", "polite");
            document.body.appendChild(region);
        }
        const toast = document.createElement("div");
        toast.className = "intellise-toast";
        showForm(toast, message, type);
        const existing = region.querySelector(".intellise-toast");
        if (existing && existing.textContent === toast.textContent) return;
        region.replaceChildren(toast);
        window.clearTimeout(region._dismissTimer);
        region._dismissTimer = window.setTimeout(() => toast.remove(), 6000);
    }

    function requestInline(options = {}) {
        return new Promise(resolve => {
            let region = document.getElementById("intelliseInlinePrompt");
            if (!region) {
                region = document.createElement("section");
                region.id = "intelliseInlinePrompt";
                region.className = "intellise-inline-prompt";
                region.setAttribute("role", "region");
                region.setAttribute("aria-live", "polite");
                region.setAttribute("aria-labelledby", "intelliseInlinePromptTitle");
                region.hidden = true;
                document.body.appendChild(region);
            }
            if (region._resolve) region._resolve(null);
            region.replaceChildren();
            const title = document.createElement("p");
            title.id = "intelliseInlinePromptTitle";
            region.setAttribute("aria-describedby", title.id);
            title.textContent = options.message || "";
            region.append(title);
            let input;
            if (options.input) {
                input = document.createElement("input");
                input.type = "text";
                input.value = options.value || "";
                input.setAttribute("aria-label", options.label || options.message || "Input");
                region.append(input);
            }
            const actions = document.createElement("div");
            actions.className = "intellise-inline-prompt__actions";
            const cancel = document.createElement("button");
            cancel.type = "button";
            cancel.className = "secondary-button";
            cancel.textContent = options.cancelText || "Cancel";
            const accept = document.createElement("button");
            accept.type = "button";
            accept.className = options.danger ? "danger-button" : "primary-button";
            accept.textContent = options.acceptText || "Continue";
            actions.append(cancel, accept);
            region.append(actions);
            region.hidden = false;
            region._resolve = value => {
                region.hidden = true;
                region._resolve = null;
                if (region._onKeydown) region.removeEventListener("keydown", region._onKeydown);
                region._onKeydown = null;
                resolve(value);
            };
            cancel.addEventListener("click", () => region._resolve(null), { once: true });
            accept.addEventListener("click", () => region._resolve(options.input ? input.value : true), { once: true });
            region._onKeydown = event => {
                if (event.key === "Escape") region._resolve(null);
                if (event.key === "Enter" && event.target === input) { event.preventDefault(); region._resolve(input.value); }
            };
            region.addEventListener("keydown", region._onKeydown);
            (input || accept).focus();
        });
    }

    window.IntelliSEFeedback = {
        showForm, clearForm, showField, clearField, showToast,
        confirmInline: (message, options = {}) => requestInline({ ...options, message }),
        promptInline: (message, value = "", options = {}) => requestInline({ ...options, message, value, input: true })
    };
})();
