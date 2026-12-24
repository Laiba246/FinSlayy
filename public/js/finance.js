// Pure finance logic: formulas, validation and summaries. No DOM access, so it is easy to test
// and can be mirrored on the backend later.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const U = FS.utils;
    const MAX_AMOUNT = 1000000000;

    function num(value) { const n = Number(value); return isFinite(n) ? n : 0; }
    function sum(list, pick) { return list.reduce(function (t, item) { return t + num(pick(item)); }, 0); }

    // ---- Budget formulas -------------------------------------------------------------------
    // Remaining Budget = Monthly Budget - Total Expenses
    // Budget Usage %   = (Total Expenses / Monthly Budget) x 100
    function budgetSummary(monthlyBudget, totalSpent) {
        const budget = num(monthlyBudget);
        const spent = Math.max(0, num(totalSpent));
        if (!(budget > 0)) {
            return { hasBudget: false, monthlyBudget: 0, totalSpent: spent, remaining: null, usagePercent: null, status: "none" };
        }
        const usage = (spent / budget) * 100;
        return {
            hasBudget: true,
            monthlyBudget: budget,
            totalSpent: spent,
            remaining: budget - spent,
            usagePercent: usage,
            status: usage > 100 ? "over" : usage >= 80 ? "warning" : "ok"
        };
    }

    // The original 50 / 30 / 20 calculator logic, unchanged. Returns null for invalid income.
    function splitFiftyThirtyTwenty(income) {
        const value = Number(income);
        if (income === "" || income === null || !isFinite(value) || value <= 0) return null;
        return { needs: value * 0.5, wants: value * 0.3, savings: value * 0.2 };
    }

    // ---- Goal formulas ---------------------------------------------------------------------
    // Remaining = Target - Saved          Progress % = (Saved / Target) x 100
    // A zero or invalid target gives 0% and 0 remaining instead of NaN / Infinity.
    function goalProgress(targetAmount, savedAmount) {
        const target = Math.max(0, num(targetAmount));
        const saved = Math.max(0, num(savedAmount));
        if (target === 0) return { target: 0, saved: saved, remaining: 0, percent: 0, completed: false };
        return {
            target: target,
            saved: saved,
            remaining: Math.max(0, target - saved),
            percent: Math.min(100, (saved / target) * 100),
            completed: saved >= target
        };
    }

    function goalStatus(goal, todayISO) {
        const p = goalProgress(goal.targetAmount, goal.savedAmount);
        if (p.completed) return "completed";
        if (goal.targetDate && goal.targetDate < todayISO) return "overdue";
        if (p.saved === 0) return "not-started";
        return "in-progress";
    }

    function goalsSummary(goals) {
        const target = sum(goals, function (g) { return Math.max(0, num(g.targetAmount)); });
        const saved = sum(goals, function (g) { return Math.max(0, num(g.savedAmount)); });
        const counted = sum(goals, function (g) { return Math.min(Math.max(0, num(g.savedAmount)), Math.max(0, num(g.targetAmount))); });
        return {
            count: goals.length,
            target: target,
            saved: saved,
            remaining: Math.max(0, target - counted),
            percent: target > 0 ? Math.min(100, (counted / target) * 100) : 0
        };
    }

    // ---- Bills -----------------------------------------------------------------------------
    function billStatus(bill, todayISO) {
        if (bill.status === "paid") return "paid";
        return bill.dueDate < todayISO ? "overdue" : "pending";
    }

    // ---- Validation / normalisation -----------------------------------------------------------
    // Each check*() takes raw form values and returns { values, errors }. The same functions run
    // in the UI and inside the data service, so invalid data cannot be stored either way.
    function checkExpense(raw) {
        const errors = {};
        const title = String(raw.title || "").trim();
        const amount = U.parseAmount(raw.amount);
        const description = String(raw.description || "").trim();
        if (!title) errors.title = "Enter an expense title.";
        else if (title.length > 100) errors.title = "Keep the title under 100 characters.";
        if (amount === null) errors.amount = "Enter the amount spent.";
        else if (amount <= 0) errors.amount = "Amount must be greater than zero.";
        else if (amount > MAX_AMOUNT) errors.amount = "That amount is too large.";
        if (FS.config.EXPENSE_CATEGORIES.indexOf(raw.category) === -1) errors.category = "Choose a category.";
        if (!raw.date) errors.date = "Choose the date of the expense.";
        else if (!U.isValidISODate(raw.date)) errors.date = "Enter a valid date.";
        if (description.length > 300) errors.description = "Keep the description under 300 characters.";
        return { values: { title: title, amount: amount, category: raw.category, date: raw.date, description: description }, errors: errors };
    }

    function checkBill(raw) {
        const errors = {};
        const name = String(raw.name || "").trim();
        const amount = U.parseAmount(raw.amount);
        const recurring = raw.recurring === true || raw.recurring === "on";
        if (!name) errors.name = "Enter the bill name.";
        else if (name.length > 100) errors.name = "Keep the name under 100 characters.";
        if (amount === null) errors.amount = "Enter the bill amount.";
        else if (amount <= 0) errors.amount = "Amount must be greater than zero.";
        else if (amount > MAX_AMOUNT) errors.amount = "That amount is too large.";
        if (!raw.dueDate) errors.dueDate = "Choose the due date.";
        else if (!U.isValidISODate(raw.dueDate)) errors.dueDate = "Enter a valid date.";
        if (FS.config.EXPENSE_CATEGORIES.indexOf(raw.category) === -1) errors.category = "Choose a category.";
        const status = raw.status === "paid" ? "paid" : "pending";
        const frequency = FS.config.BILL_FREQUENCIES.indexOf(raw.frequency) !== -1 ? raw.frequency : "Monthly";
        const values = {
            name: name, amount: amount, dueDate: raw.dueDate, category: raw.category, status: status,
            recurring: recurring, frequency: recurring ? frequency : null
        };
        if (U.isValidISODate(raw.dueDate)) values.anchorDay = Number(raw.dueDate.slice(8, 10));
        return { values: values, errors: errors };
    }

    // options.isNew: a brand-new goal may not have a target date in the past.
    function checkGoal(raw, options) {
        const errors = {};
        const name = String(raw.name || "").trim();
        const target = U.parseAmount(raw.targetAmount);
        const savedRaw = String(raw.savedAmount === undefined || raw.savedAmount === null ? "" : raw.savedAmount).trim();
        const saved = savedRaw === "" ? 0 : U.parseAmount(savedRaw);
        const description = String(raw.description || "").trim();
        if (!name) errors.name = "Enter a goal name.";
        else if (name.length > 100) errors.name = "Keep the name under 100 characters.";
        if (target === null) errors.targetAmount = "Enter your target amount.";
        else if (target <= 0) errors.targetAmount = "Target must be greater than zero.";
        else if (target > MAX_AMOUNT) errors.targetAmount = "That amount is too large.";
        if (saved === null) errors.savedAmount = "Enter a valid saved amount.";
        else if (saved < 0) errors.savedAmount = "Saved amount cannot be negative.";
        else if (saved > MAX_AMOUNT) errors.savedAmount = "That amount is too large.";
        if (!raw.targetDate) errors.targetDate = "Choose a target date.";
        else if (!U.isValidISODate(raw.targetDate)) errors.targetDate = "Enter a valid date.";
        else if (options && options.isNew && raw.targetDate < U.todayISO()) errors.targetDate = "Choose today or a future date.";
        if (description.length > 300) errors.description = "Keep the description under 300 characters.";
        return {
            values: { name: name, targetAmount: target, savedAmount: saved === null ? 0 : saved, targetDate: raw.targetDate, description: description },
            errors: errors
        };
    }

    function hasErrors(errors) { return Object.keys(errors).length > 0; }

    // ---- Summaries (what a backend /summary and /analytics endpoint would return) --------------
    // Income can change month to month. The income saved for a month carries forward to later
    // months until the user records a new one. Returns null when no income has been set yet.
    function incomeForMonth(incomeByMonth, month) {
        const keys = Object.keys(incomeByMonth || {}).filter(function (k) { return k <= month; }).sort();
        if (!keys.length) return null;
        const value = Number(incomeByMonth[keys[keys.length - 1]]);
        return isFinite(value) ? value : null;
    }

    function monthTotal(expenses, month) {
        return sum(expenses.filter(function (e) { return U.monthKey(e.date) === month; }), function (e) { return e.amount; });
    }

    function buildSummary(input) {
        const month = input.month;
        const settings = input.settings || {};
        const monthExpenses = input.expenses.filter(function (e) { return U.monthKey(e.date) === month; });
        const totalExpenses = sum(monthExpenses, function (e) { return e.amount; });
        const income = incomeForMonth(settings.incomeByMonth, month);
        const goals = goalsSummary(input.goals);
        return {
            month: month,
            income: income,
            totalExpenses: totalExpenses,
            expenseCount: monthExpenses.length,
            availableBalance: income === null ? null : income - totalExpenses,
            totalSavings: goals.saved,
            goalCount: goals.count,
            budget: budgetSummary(settings.monthlyBudget, totalExpenses)
        };
    }

    function categoryTotals(expenses, month) {
        const totals = {};
        FS.config.EXPENSE_CATEGORIES.forEach(function (c) { totals[c] = 0; });
        expenses.forEach(function (e) {
            if (U.monthKey(e.date) === month && totals[e.category] !== undefined) totals[e.category] += num(e.amount);
        });
        return totals;
    }

    function buildAnalytics(input) {
        const settings = input.settings || {};
        const months = U.lastMonths(input.month, input.months || FS.config.CHART_MONTHS);
        const budgets = {};
        FS.config.EXPENSE_CATEGORIES.forEach(function (c) {
            const value = Number((settings.categoryBudgets || {})[c]);
            budgets[c] = isFinite(value) && value > 0 ? value : 0;
        });
        return {
            month: input.month,
            months: months,
            income: months.map(function (m) { return incomeForMonth(settings.incomeByMonth, m); }),
            expenses: months.map(function (m) { return monthTotal(input.expenses, m); }),
            categories: categoryTotals(input.expenses, input.month),
            categoryBudgets: budgets
        };
    }

    FS.finance = {
        budgetSummary, splitFiftyThirtyTwenty, goalProgress, goalStatus, goalsSummary, billStatus,
        checkExpense, checkBill, checkGoal, hasErrors, incomeForMonth, buildSummary, buildAnalytics, MAX_AMOUNT
    };
})();
