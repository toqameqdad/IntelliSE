(() => {
    const form = document.getElementById("signupForm");
    const feedback = window.IntelliSEFeedback;
    const submitButton = form.querySelector('[type="submit"]');
    const ids = ["fullName", "email", "password", "confirmPassword", "terms"];
    const fields = Object.fromEntries(ids.map(id => [id, {
        input: document.getElementById(id),
        message: document.getElementById(`${id}Feedback`)
    }]));

    ids.forEach(id => fields[id].input.addEventListener("input", () => {
        feedback.clearField(fields[id].input, fields[id].message);
        feedback.clearForm("authFeedback");
        if (id === "password" || id === "confirmPassword") {
            feedback.clearField(fields.confirmPassword.input, fields.confirmPassword.message);
        }
    }));
    fields.terms.input.addEventListener("change", () => {
        feedback.clearField(fields.terms.input, fields.terms.message);
        feedback.clearForm("authFeedback");
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (submitButton.disabled) return;
        feedback.clearForm("authFeedback");
        ids.forEach(id => feedback.clearField(fields[id].input, fields[id].message));

        const fullName = fields.fullName.input.value.trim();
        const email = fields.email.input.value.trim();
        const password = fields.password.input.value;
        const confirmPassword = fields.confirmPassword.input.value;
        let valid = true;
        if (!fullName) {
            feedback.showField(fields.fullName.input, fields.fullName.message, "Enter your full name.");
            valid = false;
        }
        if (!email) {
            feedback.showField(fields.email.input, fields.email.message, "Enter your email address.");
            valid = false;
        } else if (!fields.email.input.validity.valid) {
            feedback.showField(fields.email.input, fields.email.message, "Enter a valid email address.");
            valid = false;
        }
        if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password) || password.length < 8) {
            feedback.showField(fields.password.input, fields.password.message,
                "Use at least 8 characters, including a letter and a number.");
            valid = false;
        }
        if (password !== confirmPassword) {
            feedback.showField(fields.confirmPassword.input, fields.confirmPassword.message, "Passwords do not match.");
            valid = false;
        }
        if (!fields.terms.input.checked) {
            feedback.showField(fields.terms.input, fields.terms.message, "Accept the terms and conditions to continue.");
            valid = false;
        }
        if (!valid) return;

        submitButton.disabled = true;
        form.setAttribute("aria-busy", "true");
        const originalText = submitButton.textContent;
        submitButton.textContent = "Creating account…";
        try {
            const user = await window.IntelliSE.register({ fullName, email, password, confirmPassword });
            document.getElementById("signupSuccess").hidden = false;
            const visual = document.querySelector(".auth-visual");
            const summitCelebration = document.getElementById("summitCelebration");
            visual.classList.add("journey-success");
            submitButton.textContent = "Your journey begins!";
            const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            try {
                await new Promise(resolve => setTimeout(resolve, reducedMotion ? 0 : 2200));
                summitCelebration.hidden = false;
                summitCelebration.classList.add("is-visible");
                await new Promise(resolve => setTimeout(resolve, reducedMotion ? 1200 : 1000));
            } catch {
                summitCelebration.hidden = false;
                summitCelebration.classList.add("is-visible");
            }
            location.replace(user.role === "Admin"
                ? window.IntelliSERoutes.adminDashboard
                : window.IntelliSERoutes.dashboard);
        } catch (error) {
            if (error.code === "duplicate-email") {
                feedback.showField(fields.email.input, fields.email.message, "This email address is already registered.");
            } else {
                feedback.showForm("authFeedback", error.message || "Unable to create your account. Please try again.");
            }
            submitButton.disabled = false;
            form.removeAttribute("aria-busy");
            submitButton.textContent = originalText;
        }
    });
})();
