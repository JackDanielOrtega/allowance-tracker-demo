// Purpose: Handles Sign Up form validation, account registration via /api/signup, and automatic login.
document.addEventListener("DOMContentLoaded", () => {
  // Collect signup form DOM elements
  const form = document.getElementById("signupForm");
  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const usernameError = document.getElementById("usernameError");
  const passwordError = document.getElementById("passwordError");
  const formError = document.getElementById("formError");
  const signupButton = document.getElementById("signupButton");

  // Toggle an inline error message below an individual input field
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

  // Toggle the form-level registration error banner
  function setFormError(message) {
    formError.textContent = message;
    formError.hidden = !message;
  }

  // Clear validation errors as soon as the user modifies an input
  usernameInput.addEventListener("input", () => {
    setFieldError(usernameInput, usernameError, "");
    setFormError("");
  });

  passwordInput.addEventListener("input", () => {
    setFieldError(passwordInput, passwordError, "");
    setFormError("");
  });

  // Validate fields and register the new account through /api/signup
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("");

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    let valid = true;

    if (!username) {
      setFieldError(usernameInput, usernameError, "Please choose a username.");
      valid = false;
    }
    if (!password) {
      setFieldError(passwordInput, passwordError, "Please create a password.");
      valid = false;
    }
    if (!valid) return;

    signupButton.disabled = true;
    signupButton.textContent = "Creating account...";

    try {
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setFormError(data.error || "Unable to create account.");
        return;
      }

      // Save the normalized username session and navigate to Home
      localStorage.removeItem("userId");
      localStorage.setItem("username", data.username);
      window.location.href = "/home";
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
    }
  });
});
