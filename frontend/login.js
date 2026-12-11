const loginForm = document.getElementById("loginForm");

loginForm.addEventListener("submit", function (event) {
    event.preventDefault();

    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;

    const users = JSON.parse(localStorage.getItem("users")) || [];

    const user = users.find(user =>
        user.email === email && user.password === password
    );

    if (!user) {
        return alert("Invalid email or password.");
    }

    const role = user.role === "Admin" ? "Admin" : "User";

    localStorage.setItem("loggedInUser", JSON.stringify({
        fullName: user.fullName,
        email: user.email,
        role
    }));

    window.location.href = role === "Admin"
        ? "admin-dashboard.html"
        : "dashboard.html";
});