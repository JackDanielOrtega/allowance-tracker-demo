document.addEventListener("DOMContentLoaded", () => {
  const backBtn = document.getElementById("back-btn");
  const form = document.getElementById("ai-test-form");
  const promptInput = document.getElementById("prompt-input");
  const sendBtn = document.getElementById("send-btn");
  const statusBadge = document.getElementById("status-badge");
  const responseOutput = document.getElementById("response-output");

  if (backBtn) {
    backBtn.addEventListener("click", () => {
      window.location.href = "/";
    });
  }

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const prompt = promptInput.value.trim();
      if (!prompt) return;

      sendBtn.disabled = true;
      sendBtn.textContent = "Testing...";
      statusBadge.className = "status-badge";
      statusBadge.textContent = "Connecting";
      responseOutput.textContent = "Reading MongoDB and waiting for Gemini...";

      try {
        const res = await fetch("/api/ai-test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt }),
        });

        const data = await res.json();

        if (!res.ok) {
          statusBadge.className = "status-badge error";
          statusBadge.textContent = "Error";
          responseOutput.textContent = data.error || "Request failed.";
          return;
        }

        statusBadge.className = "status-badge success";
        statusBadge.textContent = `Connected (${data.recordCount} records read)`;
        responseOutput.textContent = data.reply;
      } catch (err) {
        statusBadge.className = "status-badge error";
        statusBadge.textContent = "Network Error";
        responseOutput.textContent = err.message || "Could not reach /api/ai-test.";
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = "Run AI Test";
      }
    });
  }
});