(() => {
    const form = document.getElementById("loginForm");
    const feedback = window.IntelliSEFeedback;
    const submitButton = form.querySelector('[type="submit"]');
    const fields = ["email", "password"].map(id => ({
        input: document.getElementById(id),
        message: document.getElementById(`${id}Feedback`)
    }));

    fields.forEach(({ input, message }) => input.addEventListener("input", () => {
        feedback.clearField(input, message);
        feedback.clearForm("authFeedback");
    }));

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (submitButton.disabled) return;
        feedback.clearForm("authFeedback");
        fields.forEach(({ input, message }) => feedback.clearField(input, message));

        const email = document.getElementById("email");
        const password = document.getElementById("password");
        let valid = true;
        if (!email.value.trim()) {
            feedback.showField(email, document.getElementById("emailFeedback"), "Enter your email address.");
            valid = false;
        } else if (!email.validity.valid) {
            feedback.showField(email, document.getElementById("emailFeedback"), "Enter a valid email address.");
            valid = false;
        }
        if (!password.value) {
            feedback.showField(password, document.getElementById("passwordFeedback"), "Enter your password.");
            valid = false;
        }
        if (!valid) return;

        submitButton.disabled = true;
        form.setAttribute("aria-busy", "true");
        const originalText = submitButton.textContent;
        submitButton.textContent = "Signing in…";
        try {
            const user = await window.IntelliSE.login({
                email: email.value.trim(),
                password: password.value,
                rememberMe: document.getElementById("rememberMe").checked
            });
            location.replace(user.role === "Admin"
                ? window.IntelliSERoutes.adminDashboard
                : window.IntelliSERoutes.dashboard);
        } catch (error) {
            feedback.showForm("authFeedback", error.code === "invalid-credentials"
                ? "Invalid email or password. Please try again."
                : error.message || "Unable to sign in. Please try again.");
            submitButton.disabled = false;
            form.removeAttribute("aria-busy");
            submitButton.textContent = originalText;
        }
    });
})();
