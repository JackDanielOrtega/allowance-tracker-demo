document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("signupForm");
  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const errorMessage = document.getElementById("errorMessage");
  const signupButton = document.getElementById("signupButton");

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  function clearError() {
    errorMessage.textContent = "";
    errorMessage.hidden = true;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      showError("Please enter both a username and a password.");
      return;
    }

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
        showError(data.error || "Unable to create account.");
        return;
      }

      localStorage.setItem("userId", data.userId);
      localStorage.setItem("username", data.username);
      window.location.href = "/home";
    } catch (error) {
      showError("Unable to reach the server. Please try again.");
    } finally {
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
    }
  });
});
