document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("signupForm");
  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const usernameError = document.getElementById("usernameError");
  const passwordError = document.getElementById("passwordError");
  const formError = document.getElementById("formError");
  const signupButton = document.getElementById("signupButton");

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

      localStorage.setItem("userId", data.userId);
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
