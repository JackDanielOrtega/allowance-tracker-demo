document.addEventListener("DOMContentLoaded", () => {
  const loginBtn = document.getElementById("login-btn");
  const signupBtn = document.getElementById("signup-btn");
  const getStartedBtn = document.getElementById("get-started-btn");

  if (loginBtn) {
    loginBtn.addEventListener("click", () => {
      window.location.href = "/log-in";
    });
  }

  if (signupBtn) {
    signupBtn.addEventListener("click", () => {
      window.location.href = "/sign-up";
    });
  }

  if (getStartedBtn) {
    getStartedBtn.addEventListener("click", () => {
      window.location.href = "/sign-up";
    });
  }
});