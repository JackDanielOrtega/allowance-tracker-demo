(function checkSession() {
  const userId = localStorage.getItem("userId");
  if (!userId) {
    window.location.replace("/login");
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const userId = localStorage.getItem("userId");
  if (!userId) return;

  const form = document.getElementById("helpForm");
  const questionInput = document.getElementById("questionInput");
  const sendButton = document.getElementById("sendButton");
  const chatMessages = document.getElementById("chatMessages");

  function appendMessage(role, text) {
    const wrapper = document.createElement("div");
    wrapper.className = `message message-${role}`;

    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent =
      role === "user" ? "You" : role === "error" ? "Notice" : "AI Assistant";

    const body = document.createElement("p");
    body.className = "message-text";
    body.textContent = text;

    wrapper.appendChild(label);
    wrapper.appendChild(body);
    chatMessages.appendChild(wrapper);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return wrapper;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const question = questionInput.value.trim();
    if (!question) return;

    appendMessage("user", question);
    questionInput.value = "";
    questionInput.disabled = true;
    sendButton.disabled = true;

    const thinkingBubble = appendMessage("ai", "Thinking...");

    try {
      const response = await fetch("/api/help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, userId }),
      });

      const data = await response.json();
      thinkingBubble.remove();

      if (!response.ok) {
        appendMessage("error", data.error || "Unable to get a response right now.");
        return;
      }

      appendMessage("ai", data.answer);
    } catch (error) {
      thinkingBubble.remove();
      appendMessage("error", "Unable to reach the server. Please try again.");
    } finally {
      questionInput.disabled = false;
      sendButton.disabled = false;
      questionInput.focus();
    }
  });
});
