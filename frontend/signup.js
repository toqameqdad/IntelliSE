const signupForm = document.getElementById("signupForm");

signupForm.addEventListener("submit", function (event) {
    event.preventDefault();

    const fullName = document.getElementById("fullName").value.trim();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;
    const terms = document.getElementById("terms").checked;

    if (!fullName || !email || !password || !confirmPassword) {
        return alert("Please fill in all fields.");
    }

    if (password.length < 8) {
        return alert("Password must be at least 8 characters.");
    }

    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
        return alert("Password must contain at least one letter and one number.");
    }

    if (password !== confirmPassword) {
        return alert("Passwords do not match.");
    }

    if (!terms) {
        return alert("Please agree to the terms and conditions.");
    }

    const users = JSON.parse(localStorage.getItem("users")) || [];

    if (users.some(user => user.email === email)) {
        return alert("This email is already registered.");
    }

    const newUser = {
        fullName,
        email,
        password,
        role: "User",
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    localStorage.setItem("users", JSON.stringify(users));

    localStorage.setItem("loggedInUser", JSON.stringify({
        fullName,
        email,
        role: "User"
    }));

    window.location.href = "dashboard.html";
});