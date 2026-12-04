document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const usernameError = document.getElementById("usernameError");
  const passwordError = document.getElementById("passwordError");
  const formError = document.getElementById("formError");
  const loginButton = document.getElementById("loginButton");

  function setFieldError(input, errorEl, message) {
    if (message) {
      input.classList.add("input-invalid");
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      input.classList.remove("input-invalid");
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
  }

  function setFormError(message) {
    formError.textContent = message;
    formError.hidden = !message;
  }

  usernameInput.addEventListener("input", () => {
    setFieldError(usernameInput, usernameError, "");
    setFormError("");
  });

  passwordInput.addEventListener("input", () => {
    setFieldError(passwordInput, passwordError, "");
    setFormError("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("");

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    let valid = true;

    if (!username) {
      setFieldError(usernameInput, usernameError, "Please enter your username.");
      valid = false;
    }
    if (!password) {
      setFieldError(passwordInput, passwordError, "Please enter your password.");
      valid = false;
    }
    if (!valid) return;

    loginButton.disabled = true;
    loginButton.textContent = "Logging in...";

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setFormError(data.error || "Invalid username or password.");
        return;
      }

      localStorage.setItem("userId", data.userId);
      localStorage.setItem("username", data.username);
      window.location.href = "/home";
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      loginButton.disabled = false;
      loginButton.textContent = "Log In";
    }
  });
});
