// Purpose: Powers the History page search/filters, inline transaction editing, and confirmed deletion.

// Redirect unauthenticated visitors back to Log In before rendering the page
(function checkSession() {
  if (!localStorage.getItem("username")) {
    window.location.replace("/login");
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const username = localStorage.getItem("username");
  if (!username) return;

  // In-memory transaction list and active edit/delete target state
  let allTransactions = [];
  let editingId = null;
  let editType = "expense";
  let pendingDeleteTx = null;

  // Collect inline edit form DOM elements
  const editCard = document.getElementById("editCard");
  const editForm = document.getElementById("editForm");
  const cancelEditBtn = document.getElementById("cancelEditBtn");
  const editTypeExpense = document.getElementById("editTypeExpense");
  const editTypeIncome = document.getElementById("editTypeIncome");
  const editAmount = document.getElementById("editAmount");
  const editDate = document.getElementById("editDate");
  const editDescription = document.getElementById("editDescription");
  const editCategory = document.getElementById("editCategory");
  const editAmountError = document.getElementById("editAmountError");
  const editDateError = document.getElementById("editDateError");
  const editDescriptionError = document.getElementById("editDescriptionError");
  const editCategoryError = document.getElementById("editCategoryError");
  const editFeedback = document.getElementById("editFeedback");
  const saveEditBtn = document.getElementById("saveEditBtn");

  // Collect search, filter, and list DOM elements
  const searchInput = document.getElementById("searchInput");
  const filterType = document.getElementById("filterType");
  const filterCategory = document.getElementById("filterCategory");
  const filterRange = document.getElementById("filterRange");
  const resetFiltersBtn = document.getElementById("resetFiltersBtn");
  const historyStatus = document.getElementById("historyStatus");
  const transactionList = document.getElementById("transactionList");

  // Collect delete confirmation modal DOM elements
  const deleteModal = document.getElementById("deleteModal");
  const deletePreview = document.getElementById("deletePreview");
  const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");
  const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");

  // Format a local YYYY-MM-DD date string shifted by offsetDays
  function getLocalDateString(offsetDays = 0) {
    const now = new Date();
    now.setDate(now.getDate() + offsetDays);
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  // Check whether a transaction date falls inside the selected filter timeframe
  function inRange(txDate, range) {
    if (range === "all") return true;
    const today = getLocalDateString(0);
    if (range === "today") return txDate === today;
    if (range === "7d") return txDate >= getLocalDateString(-6) && txDate <= today;
    if (range === "30d") return txDate >= getLocalDateString(-29) && txDate <= today;
    return true;
  }

  // Format transaction amounts with +/- sign and Philippine Peso symbol
  function formatSignedAmount(type, amount) {
    const num = Number(amount) || 0;
    const formatted = num.toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${type === "income" ? "+" : "-"}₱ ${formatted}`;
  }

  // Format YYYY-MM-DD strings into readable dates like "Dec 6, 2026"
  function formatDisplayDate(dateStr) {
    const parts = String(dateStr).split("-");
    if (parts.length !== 3) return dateStr;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  // Toggle an inline error message below an edit form field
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

  // Switch active visual styling between Expense (-) and Income (+) inside the edit card
  function setEditType(type) {
    editType = type;
    editTypeExpense.className = type === "expense" ? "type-btn active-expense" : "type-btn";
    editTypeIncome.className = type === "income" ? "type-btn active-income" : "type-btn";
  }

  // Hide the inline edit card and reset any validation errors
  function closeEditForm() {
    editingId = null;
    editCard.hidden = true;
    editFeedback.hidden = true;
    setFieldError(editAmount, editAmountError, "");
    setFieldError(editDate, editDateError, "");
    setFieldError(editDescription, editDescriptionError, "");
    setFieldError(editCategory, editCategoryError, "");
  }

  // Populate and reveal the inline edit card above the transaction history list
  function openEditForm(tx) {
    editingId = tx.id;
    setEditType(tx.type);
    editAmount.value = tx.amount;
    editDate.value = tx.date;
    editDescription.value = tx.description;
    editCategory.value = tx.category;
    editFeedback.hidden = true;
    setFieldError(editAmount, editAmountError, "");
    setFieldError(editDate, editDateError, "");
    setFieldError(editDescription, editDescriptionError, "");
    setFieldError(editCategory, editCategoryError, "");
    editCard.hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Show the centered delete confirmation modal with the selected transaction's details
  function openDeleteModal(tx) {
    pendingDeleteTx = tx;
    deletePreview.innerHTML = "";

    const info = document.createElement("div");
    info.className = "tx-info";

    const desc = document.createElement("span");
    desc.className = "tx-desc";
    desc.textContent = tx.description;

    const meta = document.createElement("span");
    meta.className = "tx-meta";
    meta.textContent = `${tx.category} • ${formatDisplayDate(tx.date)}`;

    info.appendChild(desc);
    info.appendChild(meta);

    const amount = document.createElement("span");
    amount.className = `tx-amount ${tx.type}`;
    amount.textContent = formatSignedAmount(tx.type, tx.amount);

    deletePreview.appendChild(info);
    deletePreview.appendChild(amount);
    deleteModal.hidden = false;
  }

  // Hide the delete confirmation modal and clear the pending record
  function closeDeleteModal() {
    pendingDeleteTx = null;
    deleteModal.hidden = true;
  }

  // Show the Reset button only when at least one search or filter option is active
  function updateResetButton() {
    const hasFilter =
      searchInput.value.trim() !== "" ||
      filterType.value !== "all" ||
      filterCategory.value !== "all" ||
      filterRange.value !== "all";
    resetFiltersBtn.hidden = !hasFilter;
  }

  // Filter and render transaction rows for the current viewport layout
  function renderList() {
    updateResetButton();

    const query = searchInput.value.trim().toLowerCase();
    const typeVal = filterType.value;
    const catVal = filterCategory.value;
    const rangeVal = filterRange.value;

    const filtered = allTransactions.filter((tx) => {
      if (query && !tx.description.toLowerCase().includes(query)) return false;
      if (typeVal !== "all" && tx.type !== typeVal) return false;
      if (catVal !== "all" && tx.category !== catVal) return false;
      if (!inRange(tx.date, rangeVal)) return false;
      return true;
    });

    transactionList.innerHTML = "";

    if (filtered.length === 0) {
      historyStatus.textContent =
        allTransactions.length === 0
          ? "No transactions recorded yet."
          : "No transactions match your filters.";
      historyStatus.hidden = false;
      return;
    }

    historyStatus.hidden = true;

    const isMobile = window.matchMedia("(max-width: 768.98px)").matches;

    for (const tx of filtered) {
      const row = document.createElement("article");
      row.className = "tx-row";

      const info = document.createElement("div");
      info.className = "tx-info";

      const desc = document.createElement("span");
      desc.className = "tx-desc";
      desc.textContent = tx.description;

      const meta = document.createElement("div");
      meta.className = "tx-meta";

      const cat = document.createElement("span");
      cat.className = "tx-category";
      cat.textContent = tx.category;

      const dateEl = document.createElement("span");
      dateEl.textContent = formatDisplayDate(tx.date);

      meta.appendChild(cat);
      meta.appendChild(dateEl);
      info.appendChild(desc);
      info.appendChild(meta);

      const amount = document.createElement("span");
      amount.className = `tx-amount ${tx.type}`;
      amount.textContent = formatSignedAmount(tx.type, tx.amount);

      const actions = document.createElement("div");
      actions.className = "tx-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn-row-edit";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditForm(tx));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn-row-delete";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => openDeleteModal(tx));

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      if (isMobile) {
        const top = document.createElement("div");
        top.className = "tx-top-mobile";
        top.appendChild(info);
        top.appendChild(amount);
        row.appendChild(top);
        row.appendChild(actions);
      } else {
        row.appendChild(info);
        row.appendChild(amount);
        row.appendChild(actions);
      }

      transactionList.appendChild(row);
    }
  }

  // Load all transactions for the logged-in username from /api/transactions
  async function loadTransactions() {
    historyStatus.textContent = "Loading transactions...";
    historyStatus.hidden = false;

    try {
      const response = await fetch(`/api/transactions?username=${encodeURIComponent(username)}`);
      const data = await response.json();
      if (!response.ok) {
        historyStatus.textContent = data.error || "Unable to load transactions.";
        return;
      }
      allTransactions = Array.isArray(data.transactions) ? data.transactions : [];
      renderList();
    } catch {
      historyStatus.textContent = "Unable to reach the server. Please try again.";
    }
  }

  // Wire up edit form controls and live error clearing
  editTypeExpense.addEventListener("click", () => setEditType("expense"));
  editTypeIncome.addEventListener("click", () => setEditType("income"));
  cancelEditBtn.addEventListener("click", closeEditForm);

  editAmount.addEventListener("input", () => setFieldError(editAmount, editAmountError, ""));
  editDate.addEventListener("input", () => setFieldError(editDate, editDateError, ""));
  editDescription.addEventListener("input", () => setFieldError(editDescription, editDescriptionError, ""));
  editCategory.addEventListener("change", () => setFieldError(editCategory, editCategoryError, ""));

  // Validate and save edited transaction values through PUT /api/transactions
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editingId) return;
    editFeedback.hidden = true;

    const amount = Number(editAmount.value);
    const date = editDate.value;
    const description = editDescription.value.trim();
    const category = editCategory.value;

    let valid = true;
    if (!Number.isFinite(amount) || amount <= 0) {
      setFieldError(editAmount, editAmountError, "Enter an amount greater than 0.");
      valid = false;
    }
    if (!date) {
      setFieldError(editDate, editDateError, "Select a transaction date.");
      valid = false;
    }
    if (!description) {
      setFieldError(editDescription, editDescriptionError, "Enter a short description.");
      valid = false;
    }
    if (!category) {
      setFieldError(editCategory, editCategoryError, "Select a category.");
      valid = false;
    }
    if (!valid) return;

    saveEditBtn.disabled = true;
    saveEditBtn.textContent = "Saving...";

    try {
      const response = await fetch("/api/transactions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          username,
          type: editType,
          amount,
          date,
          description,
          category,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        editFeedback.textContent = data.error || "Failed to update transaction.";
        editFeedback.hidden = false;
        return;
      }

      // Replace the updated item in memory, re-sort newest first, and re-render
      const idx = allTransactions.findIndex((t) => t.id === editingId);
      if (idx !== -1) {
        allTransactions[idx] = data.transaction;
      }
      allTransactions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      closeEditForm();
      renderList();
    } catch {
      editFeedback.textContent = "Unable to reach the server. Please try again.";
      editFeedback.hidden = false;
    } finally {
      saveEditBtn.disabled = false;
      saveEditBtn.textContent = "Save Transaction";
    }
  });

  // Wire up delete confirmation modal cancel, backdrop click, and permanent deletion
  cancelDeleteBtn.addEventListener("click", closeDeleteModal);
  deleteModal.addEventListener("click", (event) => {
    if (event.target === deleteModal) closeDeleteModal();
  });

  confirmDeleteBtn.addEventListener("click", async () => {
    if (!pendingDeleteTx) return;
    const targetId = pendingDeleteTx.id;

    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Deleting...";

    try {
      const response = await fetch(
        `/api/transactions?id=${encodeURIComponent(targetId)}&username=${encodeURIComponent(username)}`,
        { method: "DELETE" }
      );

      if (response.ok) {
        allTransactions = allTransactions.filter((t) => t.id !== targetId);
        if (editingId === targetId) closeEditForm();
        closeDeleteModal();
        renderList();
      }
    } finally {
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = "Delete";
    }
  });

  // Wire up search, filter dropdowns, reset button, and responsive re-layout
  searchInput.addEventListener("input", renderList);
  filterType.addEventListener("change", renderList);
  filterCategory.addEventListener("change", renderList);
  filterRange.addEventListener("change", renderList);

  resetFiltersBtn.addEventListener("click", () => {
    searchInput.value = "";
    filterType.value = "all";
    filterCategory.value = "all";
    filterRange.value = "all";
    renderList();
  });

  window.addEventListener("resize", renderList);

  // Fetch initial transaction history on startup
  loadTransactions();
});
