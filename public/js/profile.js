(function checkSession() {
  const userId = localStorage.getItem("userId");
  if (!userId) {
    window.location.replace("/login");
  }
})();
