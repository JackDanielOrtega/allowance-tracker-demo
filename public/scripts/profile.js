// Purpose: Manages the Profile page account display, collapsible Reset Password panel, Log Out, and Delete Account confirmation modal.

// Redirect unauthenticated visitors back to Log In before rendering the page
(function checkSession() {
  if (!localStorage.getItem("username")) {
    window.location.replace("/login");
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const username = localStorage.getItem("username");
  if (!username) return;

  // Collect account display and action button elements
  const avatarCircle = document.getElementById("avatarCircle");
  const displayUsername = document.getElementById("displayUsername");
  const profileFeedback = document.getElementById("profileFeedback");
  const toggleResetBtn = document.getElementById("toggleResetBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const deleteAccountBtn = document.getElementById("deleteAccountBtn");

  // Collect collapsible Reset Password panel elements
  const resetPasswordPanel = document.getElementById("resetPasswordPanel");
  const cancelResetBtn = document.getElementById("cancelResetBtn");
  const form = document.getElementById("passwordForm");
  const currentPasswordInput = document.getElementById("currentPassword");
  const newPasswordInput = document.getElementById("newPassword");
  const confirmPasswordInput = document.getElementById("confirmPassword");
  const currentPasswordError = document.getElementById("currentPasswordError");
  const newPasswordError = document.getElementById("newPasswordError");
  const confirmPasswordError = document.getElementById("confirmPasswordError");
  const updatePasswordBtn = document.getElementById("updatePasswordBtn");

  // Collect Delete Account confirmation modal elements
  const deleteAccountModal = document.getElementById("deleteAccountModal");
  const deleteAccountUsername = document.getElementById("deleteAccountUsername");
  const deleteAccountError = document.getElementById("deleteAccountError");
  const cancelDeleteAccountBtn = document.getElementById("cancelDeleteAccountBtn");
  const confirmDeleteAccountBtn = document.getElementById("confirmDeleteAccountBtn");

  // Render the user's initial and @username on the profile card and modal
  avatarCircle.textContent = username.charAt(0).toUpperCase();
  displayUsername.textContent = `@${username}`;
  deleteAccountUsername.textContent = `@${username}`;

  // Toggle inline error text below an individual password field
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

  // Show or hide the profile-level status banner
  function showFeedback(message, kind) {
    profileFeedback.textContent = message;
    profileFeedback.className = `form-feedback ${kind}`;
    profileFeedback.hidden = !message;
  }

  // Reset all password field values and validation states
  function clearPasswordErrors() {
    setFieldError(currentPasswordInput, currentPasswordError, "");
    setFieldError(newPasswordInput, newPasswordError, "");
    setFieldError(confirmPasswordInput, confirmPasswordError, "");
  }

  // Expand the Reset Password panel above the profile action buttons
  function openResetPanel() {
    showFeedback("", "success");
    clearPasswordErrors();
    resetPasswordPanel.hidden = false;
    currentPasswordInput.focus();
  }

  // Collapse the Reset Password panel and reset its inputs
  function closeResetPanel() {
    form.reset();
    clearPasswordErrors();
    resetPasswordPanel.hidden = true;
  }

  // Open and close handlers for the Delete Account confirmation modal
  function openDeleteModal() {
    deleteAccountError.textContent = "";
    deleteAccountError.hidden = true;
    deleteAccountModal.hidden = false;
  }

  function closeDeleteModal() {
    deleteAccountError.textContent = "";
    deleteAccountError.hidden = true;
    deleteAccountModal.hidden = true;
  }

  // Toggle the Reset Password panel when clicking the Reset Password or Cancel button
  toggleResetBtn.addEventListener("click", () => {
    if (resetPasswordPanel.hidden) {
      openResetPanel();
    } else {
      closeResetPanel();
    }
  });

  cancelResetBtn.addEventListener("click", closeResetPanel);

  // Clear inline password errors immediately as the user types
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

  // Validate and submit password change requests to PUT /api/profile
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
        body: JSON.stringify({ username, currentPassword, newPassword }),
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

      closeResetPanel();
      showFeedback("Password updated successfully.", "success");
    } catch {
      showFeedback("Unable to reach the server. Please try again.", "error");
    } finally {
      updatePasswordBtn.disabled = false;
      updatePasswordBtn.textContent = "Update Password";
    }
  });

  // Log out by clearing localStorage session data and redirecting to Log In
  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("username");
    localStorage.removeItem("userId");
    window.location.href = "/login";
  });

  // Wire up Delete Account modal open, cancel, backdrop close, and confirmed deletion
  deleteAccountBtn.addEventListener("click", openDeleteModal);
  cancelDeleteAccountBtn.addEventListener("click", closeDeleteModal);
  deleteAccountModal.addEventListener("click", (event) => {
    if (event.target === deleteAccountModal) closeDeleteModal();
  });

  confirmDeleteAccountBtn.addEventListener("click", async () => {
    confirmDeleteAccountBtn.disabled = true;
    confirmDeleteAccountBtn.textContent = "Deleting...";
    deleteAccountError.hidden = true;

    try {
      const response = await fetch(`/api/profile?username=${encodeURIComponent(username)}`, {
        method: "DELETE",
      });

      const data = await response.json();
      if (!response.ok) {
        deleteAccountError.textContent = data.error || "Failed to delete account.";
        deleteAccountError.hidden = false;
        return;
      }

      // Clear session after deleting the account and all linked transactions
      localStorage.removeItem("username");
      localStorage.removeItem("userId");
      window.location.href = "/login";
    } catch {
      deleteAccountError.textContent = "Unable to reach the server. Please try again.";
      deleteAccountError.hidden = false;
    } finally {
      confirmDeleteAccountBtn.disabled = false;
      confirmDeleteAccountBtn.textContent = "Delete Account";
    }
  });
});
