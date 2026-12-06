(function checkSession() {
  if (!localStorage.getItem("userId")) {
    window.location.replace("/login");
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const userId = localStorage.getItem("userId");
  const username = localStorage.getItem("username") || "user";
  if (!userId) return;

  const avatarCircle = document.getElementById("avatarCircle");
  const displayUsername = document.getElementById("displayUsername");
  const form = document.getElementById("passwordForm");
  const currentPasswordInput = document.getElementById("currentPassword");
  const newPasswordInput = document.getElementById("newPassword");
  const confirmPasswordInput = document.getElementById("confirmPassword");
  const currentPasswordError = document.getElementById("currentPasswordError");
  const newPasswordError = document.getElementById("newPasswordError");
  const confirmPasswordError = document.getElementById("confirmPasswordError");
  const passwordFeedback = document.getElementById("passwordFeedback");
  const updatePasswordBtn = document.getElementById("updatePasswordBtn");
  const logoutBtn = document.getElementById("logoutBtn");

  avatarCircle.textContent = username.charAt(0).toUpperCase();
  displayUsername.textContent = `@${username}`;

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

  function showFeedback(message, kind) {
    passwordFeedback.textContent = message;
    passwordFeedback.className = `form-feedback ${kind}`;
    passwordFeedback.hidden = !message;
  }

  currentPasswordInput.addEventListener("input", () => {
    setFieldError(currentPasswordInput, currentPasswordError, "");
    showFeedback("", "success");
  });

  newPasswordInput.addEventListener("input", () => {
    setFieldError(newPasswordInput, newPasswordError, "");
    showFeedback("", "success");
  });

  confirmPasswordInput.addEventListener("input", () => {
    setFieldError(confirmPasswordInput, confirmPasswordError, "");
    showFeedback("", "success");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showFeedback("", "success");

    const currentPassword = currentPasswordInput.value;
    const newPassword = newPasswordInput.value;
    const confirmPassword = confirmPasswordInput.value;
    let valid = true;

    if (!currentPassword) {
      setFieldError(currentPasswordInput, currentPasswordError, "Enter your current password.");
      valid = false;
    }
    if (!newPassword) {
      setFieldError(newPasswordInput, newPasswordError, "Enter a new password.");
      valid = false;
    }
    if (!confirmPassword) {
      setFieldError(confirmPasswordInput, confirmPasswordError, "Confirm your new password.");
      valid = false;
    } else if (newPassword && newPassword !== confirmPassword) {
      setFieldError(confirmPasswordInput, confirmPasswordError, "Password doesn't match.");
      valid = false;
    }
    if (!valid) return;

    updatePasswordBtn.disabled = true;
    updatePasswordBtn.textContent = "Updating...";

    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, currentPassword, newPassword }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (response.status === 400 && data.error && data.error.toLowerCase().includes("current")) {
          setFieldError(currentPasswordInput, currentPasswordError, data.error);
        } else {
          showFeedback(data.error || "Failed to update password.", "error");
        }
        return;
      }

      form.reset();
      showFeedback("Password updated successfully.", "success");
    } catch {
      showFeedback("Unable to reach the server. Please try again.", "error");
    } finally {
      updatePasswordBtn.disabled = false;
      updatePasswordBtn.textContent = "Update Password";
    }
  });

  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    window.location.href = "/login";
  });
});
