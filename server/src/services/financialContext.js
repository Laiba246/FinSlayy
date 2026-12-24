const MAX_CONTEXT_CHARS = 12000;

/**
 * Sanitizes only the explicitly supplied financial context. The server never
 * fabricates missing income, transactions, budgets, goals or bills.
 */
export function sanitizeFinancialContext(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const allowed = {
    currency: typeof input.currency === "string" ? input.currency.slice(0, 12) : "Rs.",
    month: typeof input.month === "string" && /^\d{4}-\d{2}$/.test(input.month) ? input.month : null,
    income: finiteOrNull(input.income),
    totalExpenses: finiteOrNull(input.totalExpenses),
    availableBalance: finiteOrNull(input.availableBalance),
    monthlyBudget: finiteOrNull(input.monthlyBudget),
    expenses: Array.isArray(input.expenses) ? input.expenses.slice(0, 100).map(e => ({
      title: safeText(e?.title || e?.name, 100),
      category: safeText(e?.category, 60),
      amount: finiteOrNull(e?.amount),
      date: safeText(e?.date, 20)
    })) : [],
    goals: Array.isArray(input.goals) ? input.goals.slice(0, 30).map(g => ({
      name: safeText(g?.name, 100),
      targetAmount: finiteOrNull(g?.targetAmount),
      savedAmount: finiteOrNull(g?.savedAmount),
      targetDate: safeText(g?.targetDate, 20)
    })) : [],
    bills: Array.isArray(input.bills) ? input.bills.slice(0, 30).map(b => ({
      name: safeText(b?.name, 100),
      amount: finiteOrNull(b?.amount),
      dueDate: safeText(b?.dueDate, 20),
      status: safeText(b?.status, 20)
    })) : []
  };
  const serialized = JSON.stringify(allowed);
  if (serialized.length > MAX_CONTEXT_CHARS) {
    allowed.expenses = allowed.expenses.slice(0, 30);
    allowed.goals = allowed.goals.slice(0, 15);
    allowed.bills = allowed.bills.slice(0, 15);
  }
  return allowed;
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function safeText(value, max) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, "").slice(0, max) : "";
}

export function formatFinancialContext(context) {
  if (!context) return "No verified financial records were provided for this request.";
  return `USER FINANCIAL CONTEXT (user-entered app records; null means unavailable):\n${JSON.stringify(context)}`;
}
