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
        region.replaceChildren(toast);
        window.setTimeout(() => toast.remove(), 6000);
    }

    window.IntelliSEFeedback = { showForm, clearForm, showField, clearField, showToast };
})();
