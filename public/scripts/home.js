// Purpose: Powers the Home dashboard summary cards, rolling timeframe filters, and Add Transaction form.

// Redirect unauthenticated visitors back to Log In before rendering the page
(function checkSession() {
  if (!localStorage.getItem("username")) {
    window.location.replace("/login");
  }
})();

document.addEventListener("DOMContentLoaded", () => {
  const username = localStorage.getItem("username");
  if (!username) return;

  // Display labels for each rolling timeframe filter
  const RANGE_LABELS = {
    today: "Today",
    "7d": "Last 7 Days",
    "30d": "Last 30 Days",
    all: "All Time",
  };

  // In-memory state for loaded transactions and active UI selections
  let allTransactions = [];
  let activeRange = "today";
  let selectedType = "expense";

  // Collect summary and form DOM elements
  const availableBalanceEl = document.getElementById("availableBalance");
  const totalAllowanceEl = document.getElementById("totalAllowance");
  const totalExpensesEl = document.getElementById("totalExpenses");
  const allowanceRangeTag = document.getElementById("allowanceRangeTag");
  const expenseRangeTag = document.getElementById("expenseRangeTag");
  const timeframeButtons = document.querySelectorAll(".timeframe-btn");

  const form = document.getElementById("transactionForm");
  const typeExpenseBtn = document.getElementById("typeExpense");
  const typeIncomeBtn = document.getElementById("typeIncome");
  const amountInput = document.getElementById("amount");
  const dateInput = document.getElementById("date");
  const descriptionInput = document.getElementById("description");
  const categorySelect = document.getElementById("category");
  const amountError = document.getElementById("amountError");
  const dateError = document.getElementById("dateError");
  const descriptionError = document.getElementById("descriptionError");
  const categoryError = document.getElementById("categoryError");
  const formFeedback = document.getElementById("formFeedback");
  const addButton = document.getElementById("addButton");

  // Format a local YYYY-MM-DD date string shifted by offsetDays
  function getLocalDateString(offsetDays = 0) {
    const now = new Date();
    now.setDate(now.getDate() + offsetDays);
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  // Format numeric totals as Philippine Pesos with 2 decimal places
  function formatPeso(value) {
    const sign = value < 0 ? "-" : "";
    const formatted = Math.abs(value).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${sign}₱ ${formatted}`;
  }

  // Check whether a transaction date falls inside the active rolling timeframe
  function inRange(txDate, range) {
    if (range === "all") return true;
    const today = getLocalDateString(0);
    if (range === "today") return txDate === today;
    if (range === "7d") return txDate >= getLocalDateString(-6) && txDate <= today;
    if (range === "30d") return txDate >= getLocalDateString(-29) && txDate <= today;
    return true;
  }

  // Recalculate all-time Available Balance and timeframe-filtered Allowance & Expenses
  function renderSummary() {
    let allTimeIncome = 0;
    let allTimeExpense = 0;
    let rangeIncome = 0;
    let rangeExpense = 0;

    for (const tx of allTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        allTimeIncome += amt;
        if (inRange(tx.date, activeRange)) rangeIncome += amt;
      } else {
        allTimeExpense += amt;
        if (inRange(tx.date, activeRange)) rangeExpense += amt;
      }
    }

    availableBalanceEl.textContent = formatPeso(allTimeIncome - allTimeExpense);
    totalAllowanceEl.textContent = formatPeso(rangeIncome);
    totalExpensesEl.textContent = formatPeso(rangeExpense);
    allowanceRangeTag.textContent = RANGE_LABELS[activeRange];
    expenseRangeTag.textContent = RANGE_LABELS[activeRange];
  }

  // Toggle inline validation error text under a specific field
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

  // Display a success or error status banner above the submit button
  function showFeedback(message, kind) {
    formFeedback.textContent = message;
    formFeedback.className = `form-feedback ${kind}`;
    formFeedback.hidden = !message;
  }

  // Switch active visual styling between Expense (-) and Income (+)
  function setType(type) {
    selectedType = type;
    typeExpenseBtn.className = type === "expense" ? "type-btn active-expense" : "type-btn";
    typeIncomeBtn.className = type === "income" ? "type-btn active-income" : "type-btn";
  }

  // Fetch all saved transactions for the logged-in username from MongoDB
  async function loadTransactions() {
    try {
      const response = await fetch(`/api/transactions?username=${encodeURIComponent(username)}`);
      const data = await response.json();
      if (response.ok && Array.isArray(data.transactions)) {
        allTransactions = data.transactions;
        renderSummary();
      }
    } catch {
      showFeedback("Could not load your saved transactions.", "error");
    }
  }

  // Handle timeframe tab switches (Today, Last 7 Days, Last 30 Days, All Time)
  timeframeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeRange = btn.dataset.range;
      timeframeButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });
      renderSummary();
    });
  });

  // Wire up transaction type toggle and live error clearing on inputs
  typeExpenseBtn.addEventListener("click", () => setType("expense"));
  typeIncomeBtn.addEventListener("click", () => setType("income"));

  amountInput.addEventListener("input", () => setFieldError(amountInput, amountError, ""));
  dateInput.addEventListener("input", () => setFieldError(dateInput, dateError, ""));
  descriptionInput.addEventListener("input", () => setFieldError(descriptionInput, descriptionError, ""));
  categorySelect.addEventListener("change", () => setFieldError(categorySelect, categoryError, ""));

  // Default the date picker to today's local date
  dateInput.value = getLocalDateString(0);

  // Validate and submit a new transaction to POST /api/transactions
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showFeedback("", "success");

    const amount = Number(amountInput.value);
    const date = dateInput.value;
    const description = descriptionInput.value.trim();
    const category = categorySelect.value;

    let valid = true;
    if (!Number.isFinite(amount) || amount <= 0) {
      setFieldError(amountInput, amountError, "Enter an amount greater than 0.");
      valid = false;
    }
    if (!date) {
      setFieldError(dateInput, dateError, "Select a transaction date.");
      valid = false;
    }
    if (!description) {
      setFieldError(descriptionInput, descriptionError, "Enter a short description.");
      valid = false;
    }
    if (!category) {
      setFieldError(categorySelect, categoryError, "Select a category.");
      valid = false;
    }
    if (!valid) return;

    addButton.disabled = true;
    addButton.textContent = "Saving...";

    try {
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          type: selectedType,
          amount,
          date,
          description,
          category,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        showFeedback(data.error || "Failed to save transaction.", "error");
        return;
      }

      // Prepend the new record, update totals, and clear the form
      allTransactions.unshift(data.transaction);
      renderSummary();
      amountInput.value = "";
      descriptionInput.value = "";
      categorySelect.value = "";
      dateInput.value = getLocalDateString(0);
      showFeedback("Transaction added.", "success");
    } catch {
      showFeedback("Unable to reach the server. Please try again.", "error");
    } finally {
      addButton.disabled = false;
      addButton.textContent = "Add Transaction";
    }
  });

  // Load initial dashboard totals on startup
  loadTransactions();
});
