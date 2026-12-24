// Expenses & Budget: add/edit/delete expenses, budget calculator, category budgets, charts and bills.
// All data goes through FinSlayy.data, so connecting a backend does not change this file.

document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const el = U.el;
    const F = FS.finance;
    const UI = FS.ui;
    const CATS = FS.config.EXPENSE_CATEGORIES;
    const $ = function (selector) { return document.querySelector(selector); };
    const month = U.currentMonthKey();

    const state = { expenses: [], bills: [], settings: {}, summary: null, analytics: null, selected: new Set(), editingId: null };

    // ---- Small helpers -------------------------------------------------------------------------
    function setStatus(node, text, isError) {
        node.textContent = text || "";
        node.classList.toggle("error", !!isError);
    }

    function fillSelect(select, values, placeholder) {
        select.textContent = "";
        if (placeholder) select.appendChild(el("option", { value: "", text: placeholder }));
        values.forEach(function (v) { select.appendChild(el("option", { value: v.value || v, text: v.label || v })); });
    }

    // Shows server/validation field errors on a form, or a general message in the status line.
    function handleError(err, form, statusNode) {
        if (err && err.fields && form) UI.showFormErrors(form, err.fields);
        else setStatus(statusNode, (err && err.message) || "Something went wrong. Please try again.", true);
    }

    async function refresh() {
        try {
            const r = await Promise.all([
                FS.data.list("expenses"), FS.data.list("bills"), FS.data.getSettings(),
                FS.data.getSummary(month), FS.data.getAnalytics(month)
            ]);
            state.expenses = r[0]; state.bills = r[1]; state.settings = r[2]; state.summary = r[3]; state.analytics = r[4];
            renderAll();
        } catch (err) {
            UI.toast(err.message || "Could not load your data.", "error");
        }
    }

    function renderAll() {
        renderMonthFilter();
        renderTransactions();
        renderBudget();
        renderCategoryRows();
        renderCharts();
        renderBills();
    }

    // =========================================================================================
    // A. ADD / EDIT EXPENSE
    // =========================================================================================
    const expenseForm = $("#add-expense-form");
    const expenseMessage = $("#expense-message");

    fillSelect(expenseForm.elements.category, CATS, "Choose a category");

    function resetExpenseForm() {
        expenseForm.reset();
        UI.clearFormErrors(expenseForm);
        expenseForm.elements.date.value = U.todayISO();
        state.editingId = null;
        $("#expense-form-title").textContent = "Add expense";
        $("#expense-submit").textContent = "Add Expense";
    }

    expenseForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setStatus(expenseMessage, "");
        const check = F.checkExpense(UI.formValues(expenseForm));
        if (!UI.showFormErrors(expenseForm, check.errors)) return;
        const submit = $("#expense-submit");
        submit.disabled = true;
        try {
            const editing = state.editingId;
            if (editing) await FS.data.update("expenses", editing, check.values);
            else await FS.data.create("expenses", check.values);
            resetExpenseForm();
            setStatus(expenseMessage, editing ? "Expense updated." : "Expense added.");
            await refresh();
        } catch (err) {
            handleError(err, expenseForm, expenseMessage);
        } finally {
            submit.disabled = false;
        }
    });

    $("#expense-cancel").addEventListener("click", function () { resetExpenseForm(); setStatus(expenseMessage, ""); });

    function startEdit(expense) {
        state.editingId = expense.id;
        UI.clearFormErrors(expenseForm);
        const f = expenseForm.elements;
        f.title.value = expense.title;
        f.amount.value = expense.amount;
        f.category.value = expense.category;
        f.date.value = expense.date;
        f.description.value = expense.description || "";
        $("#expense-form-title").textContent = "Edit expense";
        $("#expense-submit").textContent = "Save changes";
        setStatus(expenseMessage, "Editing “" + expense.title + "”. Save your changes or choose Cancel / Reset.");
        $("#add-expense").scrollIntoView({ behavior: "smooth", block: "start" });
        f.title.focus({ preventScroll: true });
    }

    // =========================================================================================
    // B. RECENT TRANSACTIONS
    // =========================================================================================
    const tbody = $("#transaction-list");
    const searchInput = $("#transaction-search");
    const categoryFilter = $("#category-filter");
    const monthFilter = $("#month-filter");
    const sortSelect = $("#sort-transactions");

    fillSelect(categoryFilter, [{ value: "all", label: "All categories" }].concat(CATS.map(function (c) { return { value: c, label: c }; })));

    function renderMonthFilter() {
        const previous = monthFilter.value || "all";
        const months = Array.from(new Set(state.expenses.map(function (e) { return U.monthKey(e.date); }))).sort().reverse();
        fillSelect(monthFilter, [{ value: "all", label: "All months" }].concat(months.map(function (m) { return { value: m, label: U.monthLabel(m) }; })));
        monthFilter.value = months.indexOf(previous) !== -1 ? previous : "all";
    }

    function visibleExpenses() {
        const text = searchInput.value.trim().toLowerCase();
        const list = state.expenses.filter(function (x) {
            const categoryOk = categoryFilter.value === "all" || x.category === categoryFilter.value;
            const monthOk = monthFilter.value === "all" || U.monthKey(x.date) === monthFilter.value;
            const textOk = (x.title + " " + (x.description || "")).toLowerCase().indexOf(text) !== -1;
            return categoryOk && monthOk && textOk;
        });
        const by = {
            "date-new": function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; },
            "date-old": function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; },
            "amount-high": function (a, b) { return b.amount - a.amount; },
            "amount-low": function (a, b) { return a.amount - b.amount; },
            "name-az": function (a, b) { return a.title.toLowerCase() < b.title.toLowerCase() ? -1 : a.title.toLowerCase() > b.title.toLowerCase() ? 1 : 0; }
        };
        return list.sort(by[sortSelect.value] || by["date-new"]);
    }

    function actionButton(label, action, id, cls) {
        return el("button", { type: "button", class: "btn btn-sm " + cls, text: label, dataset: { action: action, id: id } });
    }

    function renderTransactions() {
        const items = visibleExpenses();
        tbody.textContent = "";
        $("#transaction-caption").textContent = state.expenses.length
            ? "Showing " + items.length + " of " + state.expenses.length + " expense records"
            : "Your expense records";

        if (!items.length) {
            const message = state.expenses.length ? "No transactions match your search or filters." : "No expenses yet. Add your first expense above.";
            tbody.appendChild(el("tr", null, el("td", { colspan: "5", class: "empty-cell", text: message })));
        }
        items.forEach(function (x) {
            const selected = state.selected.has(x.id);
            tbody.appendChild(el("tr", { class: selected ? "selected-row" : false },
                el("td", { class: "table-title" }, x.title, x.description ? el("small", { text: x.description }) : null),
                el("td", null, el("span", { class: "badge badge-cat", text: x.category })),
                el("td", { text: U.formatDate(x.date) }),
                el("td", { class: "amount", text: U.formatMoney(x.amount) }),
                el("td", { class: "actions" },
                    actionButton(selected ? "Selected" : "Select", "select", x.id, "btn-outline"),
                    actionButton("Edit", "edit", x.id, "btn-outline"),
                    actionButton("Delete", "delete", x.id, "btn-danger"))
            ));
        });
        renderSelectedSummary();
    }

    // reduce() totals the selected transactions.
    function renderSelectedSummary() {
        const summary = state.expenses.reduce(function (r, x) {
            if (state.selected.has(x.id)) { r.count += 1; r.amount += x.amount; }
            return r;
        }, { count: 0, amount: 0 });
        $("#selected-count").textContent = summary.count;
        $("#selected-total").textContent = U.formatMoney(summary.amount);
    }

    // Event delegation: one listener handles every row button.
    tbody.addEventListener("click", async function (e) {
        const button = e.target.closest("button[data-action]");
        if (!button) return;
        const id = button.dataset.id;
        const expense = state.expenses.find(function (x) { return x.id === id; });
        if (!expense) return;

        if (button.dataset.action === "select") {
            if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
            renderTransactions();
        } else if (button.dataset.action === "edit") {
            startEdit(expense);
        } else if (button.dataset.action === "delete") {
            const ok = await UI.confirmDialog("Delete “" + expense.title + "” (" + U.formatMoney(expense.amount) + ")? This cannot be undone.", { title: "Delete expense" });
            if (!ok) return;
            try {
                await FS.data.remove("expenses", id);
                state.selected.delete(id);
                if (state.editingId === id) resetExpenseForm();
                UI.toast("Expense deleted.");
                await refresh();
            } catch (err) { UI.toast(err.message, "error"); }
        }
    });

    [searchInput, categoryFilter, monthFilter, sortSelect].forEach(function (control) {
        control.addEventListener(control === searchInput ? "input" : "change", renderTransactions);
    });

    // =========================================================================================
    // C. BUDGET CALCULATOR
    // =========================================================================================
    const budgetForm = $("#budget-form");
    const budgetMessage = $("#budget-message");

    function renderBudget() {
        const b = state.summary.budget;
        const spent = state.summary.totalExpenses;
        $("#budget-month").textContent = "Figures for " + U.monthLabel(month);
        $("#res-budget").textContent = b.hasBudget ? U.formatMoney(b.monthlyBudget) : "Not set";
        $("#res-spent").textContent = U.formatMoney(spent);
        const remaining = $("#res-remaining");
        remaining.textContent = b.hasBudget ? U.formatMoney(b.remaining) : "—";
        remaining.className = b.hasBudget && b.remaining < 0 ? "bad" : "";
        $("#res-usage").textContent = b.hasBudget ? U.formatPercent(b.usagePercent) : "—";

        const fill = $("#budget-bar-fill");
        const width = b.hasBudget ? Math.min(100, b.usagePercent) : 0;
        fill.style.width = width + "%";
        fill.className = "bar-fill" + (b.status === "warning" ? " warning" : b.status === "over" ? " over" : "");
        $("#budget-bar").setAttribute("aria-valuenow", String(Math.round(width)));

        const note = $("#budget-note");
        note.className = "muted";
        if (b.status === "none") note.textContent = "Set a monthly budget to track how much you have left.";
        else if (b.status === "over") { note.textContent = "You are over budget by " + U.formatMoney(Math.abs(b.remaining)) + "."; note.className = "bad"; }
        else if (b.status === "warning") note.textContent = "You have used " + U.formatPercent(b.usagePercent) + " of your budget. Watch your spending.";
        else { note.textContent = "You're within your budget."; note.className = "good"; }
    }

    function fillBudgetInput() {
        const v = state.settings.monthlyBudget;
        budgetForm.elements.monthlyBudget.value = v ? v : "";
    }

    async function saveMonthlyBudget(value, messageNode) {
        await FS.data.saveSettings({ monthlyBudget: value });
        await refresh();
        fillBudgetInput();
        setStatus(messageNode, "Monthly budget saved.");
    }

    budgetForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setStatus(budgetMessage, "");
        const input = budgetForm.elements.monthlyBudget;
        const value = U.parseAmount(input.value);
        if (value === null) { UI.fieldError(input, "Enter your monthly budget."); input.focus(); return; }
        if (value <= 0) { UI.fieldError(input, "Budget must be greater than zero."); input.focus(); return; }
        if (value > F.MAX_AMOUNT) { UI.fieldError(input, "That amount is too large."); input.focus(); return; }
        UI.fieldError(input, "");
        try { await saveMonthlyBudget(value, budgetMessage); }
        catch (err) { handleError(err, budgetForm, budgetMessage); }
    });

    // 50/30/20 planner: the original calculator logic (F.splitFiftyThirtyTwenty) now lives here.
    const plannerForm = $("#planner-form");
    let plan = null;
    plannerForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const input = plannerForm.elements.income;
        plan = F.splitFiftyThirtyTwenty(input.value);
        const message = $("#planner-message");
        if (!plan) {
            UI.fieldError(input, "Please enter a valid income greater than zero.");
            $("#planner-results").hidden = true;
            $("#apply-plan").hidden = true;
            setStatus(message, "");
            return;
        }
        UI.fieldError(input, "");
        $("#plan-needs").textContent = U.formatMoney(plan.needs);
        $("#plan-wants").textContent = U.formatMoney(plan.wants);
        $("#plan-savings").textContent = U.formatMoney(plan.savings);
        $("#planner-results").hidden = false;
        $("#apply-plan").hidden = false;
        setStatus(message, "Your monthly income has been divided into needs, wants and savings.");
    });

    $("#apply-plan").addEventListener("click", async function () {
        if (!plan) return;
        try { await saveMonthlyBudget(plan.needs + plan.wants, $("#planner-message")); }
        catch (err) { handleError(err, null, $("#planner-message")); }
    });

    // Category-wise budget tracking. Rows are built once so typing is never overwritten.
    const categoryForm = $("#category-budget-form");
    const categoryRefs = {};
    CATS.forEach(function (category) {
        const input = el("input", { type: "number", name: category, min: "0", step: "any", inputmode: "decimal", "aria-label": category + " monthly budget", placeholder: "No limit" });
        const refs = {
            input: input,
            spent: el("td", { class: "amount" }),
            remaining: el("td", { class: "amount" }),
            fill: el("div", { class: "bar-fill" }),
            percent: el("span", { class: "muted" })
        };
        categoryRefs[category] = refs;
        $("#category-rows").appendChild(el("tr", null,
            el("th", { scope: "row", class: "row-head", text: category }),
            el("td", null, input),
            refs.spent, refs.remaining,
            el("td", { class: "usage-cell" }, el("div", { class: "bar" }, refs.fill), refs.percent)
        ));
    });

    function fillCategoryInputs() {
        CATS.forEach(function (c) {
            const v = state.analytics.categoryBudgets[c];
            categoryRefs[c].input.value = v > 0 ? v : "";
        });
    }

    function renderCategoryRows() {
        const a = state.analytics;
        let total = 0;
        CATS.forEach(function (c) {
            const r = categoryRefs[c];
            const budget = a.categoryBudgets[c];
            const spent = a.categories[c];
            total += budget;
            r.spent.textContent = U.formatMoney(spent);
            if (budget > 0) {
                const usage = (spent / budget) * 100;
                r.remaining.textContent = U.formatMoney(budget - spent);
                r.remaining.className = "amount" + (budget - spent < 0 ? " bad" : "");
                r.fill.style.width = Math.min(100, usage) + "%";
                r.fill.className = "bar-fill" + (usage > 100 ? " over" : usage >= 80 ? " warning" : "");
                r.percent.textContent = U.formatPercent(usage) + " used";
            } else {
                r.remaining.textContent = "—";
                r.remaining.className = "amount";
                r.fill.style.width = "0%";
                r.fill.className = "bar-fill";
                r.percent.textContent = "No limit set";
            }
        });
        const note = $("#category-total-note");
        const monthly = state.summary.budget;
        if (total > 0 && monthly.hasBudget && total > monthly.monthlyBudget) {
            setStatus(note, "Your category budgets total " + U.formatMoney(total) + ", which is more than your monthly budget of " + U.formatMoney(monthly.monthlyBudget) + ".", true);
        } else {
            setStatus(note, total > 0 ? "Category budgets total " + U.formatMoney(total) + "." : "");
        }
    }

    categoryForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const message = $("#category-message");
        setStatus(message, "");
        const budgets = {};
        let firstBad = null;
        CATS.forEach(function (c) {
            const input = categoryRefs[c].input;
            const raw = input.value.trim();
            const value = raw === "" ? 0 : U.parseAmount(raw);
            let error = "";
            if (value === null || value < 0) error = "Enter 0 or more.";
            else if (value > F.MAX_AMOUNT) error = "Too large.";
            UI.fieldError(input, error);
            if (error && !firstBad) firstBad = input;
            budgets[c] = value;
        });
        if (firstBad) { firstBad.focus(); return; }
        try {
            await FS.data.saveSettings({ categoryBudgets: budgets });
            await refresh();
            fillCategoryInputs();
            setStatus(message, "Category budgets saved.");
        } catch (err) { handleError(err, null, message); }
    });

    // =========================================================================================
    // D. GRAPHS
    // =========================================================================================
    function renderCharts() {
        const label = "(" + U.monthLabel(month) + ")";
        $("#chart-category-month").textContent = label;
        $("#chart-budget-month").textContent = label;
        if (!FS.charts.ready()) return;
        FS.charts.monthlyExpenses("chart-monthly", state.analytics, "bar");
        FS.charts.categoryDoughnut("chart-category-exp", state.analytics);
        FS.charts.budgetVsActual("chart-budget-actual", state.analytics);
    }

    // =========================================================================================
    // E. UPCOMING BILLS
    // =========================================================================================
    const billForm = $("#add-bill-form");
    const billMessage = $("#bill-message");
    const billTable = $("#bill-table");
    const billFilter = $("#bill-filter");

    fillSelect(billForm.elements.category, CATS);
    fillSelect(billForm.elements.frequency, FS.config.BILL_FREQUENCIES);

    function resetBillForm() {
        billForm.reset();
        UI.clearFormErrors(billForm);
        billForm.elements.category.value = "Bills";
        billForm.elements.frequency.hidden = true;
    }
    resetBillForm();

    billForm.elements.recurring.addEventListener("change", function () {
        billForm.elements.frequency.hidden = !billForm.elements.recurring.checked;
    });
    $("#bill-reset").addEventListener("click", function () { resetBillForm(); setStatus(billMessage, ""); });

    billForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setStatus(billMessage, "");
        const raw = UI.formValues(billForm);
        const check = F.checkBill(raw);
        if (!UI.showFormErrors(billForm, check.errors)) return;
        try {
            // Always saved as pending first, so a recurring bill that starts as "paid" also schedules its next one.
            const created = await FS.data.create("bills", Object.assign({}, check.values, { status: "pending" }));
            if (check.values.status === "paid") await FS.data.setBillPaid(created.id, true);
            resetBillForm();
            setStatus(billMessage, "Bill added.");
            await refresh();
        } catch (err) { handleError(err, billForm, billMessage); }
    });

    billFilter.addEventListener("change", renderBills);

    function renderBills() {
        const today = U.todayISO();
        const withStatus = state.bills.map(function (b) { return { bill: b, status: F.billStatus(b, today) }; });

        // Unpaid bills first (soonest due date first), then paid bills (most recent first).
        withStatus.sort(function (a, b) {
            const aPaid = a.status === "paid", bPaid = b.status === "paid";
            if (aPaid !== bPaid) return aPaid ? 1 : -1;
            if (aPaid) return a.bill.dueDate < b.bill.dueDate ? 1 : -1;
            return a.bill.dueDate < b.bill.dueDate ? -1 : a.bill.dueDate > b.bill.dueDate ? 1 : 0;
        });

        const unpaid = withStatus.filter(function (x) { return x.status !== "paid"; });
        const overdue = withStatus.filter(function (x) { return x.status === "overdue"; });
        const unpaidTotal = unpaid.reduce(function (t, x) { return t + x.bill.amount; }, 0);
        $("#bill-summary").textContent = state.bills.length
            ? unpaid.length + (unpaid.length === 1 ? " unpaid bill" : " unpaid bills") + " totalling " + U.formatMoney(unpaidTotal) + (overdue.length ? " (" + overdue.length + " overdue)" : "")
            : "No bills yet.";

        const shown = withStatus.filter(function (x) { return billFilter.value === "all" || x.status === billFilter.value; });
        billTable.textContent = "";
        if (!shown.length) {
            billTable.appendChild(el("tr", null, el("td", { colspan: "6", class: "empty-cell",
                text: state.bills.length ? "No bills match this filter." : "No bills yet. Add one above to see it here and on your dashboard." })));
        }
        shown.forEach(function (x) {
            const b = x.bill;
            const isPaid = x.status === "paid";
            billTable.appendChild(el("tr", null,
                el("td", { class: "table-title" }, b.name, b.recurring ? el("small", { text: "Repeats " + String(b.frequency).toLowerCase() }) : null),
                el("td", null, el("span", { class: "badge badge-cat", text: b.category })),
                el("td", { text: U.formatDate(b.dueDate) }),
                el("td", { class: "amount", text: U.formatMoney(b.amount) }),
                el("td", null, el("span", { class: "badge badge-" + x.status, text: x.status === "paid" ? "Paid" : x.status === "overdue" ? "Overdue" : "Pending" })),
                el("td", { class: "actions" },
                    actionButton(isPaid ? "Mark unpaid" : "Mark paid", isPaid ? "unpay" : "pay", b.id, isPaid ? "btn-outline" : "btn-mint"),
                    actionButton("Delete", "delete-bill", b.id, "btn-danger"))
            ));
        });
    }

    billTable.addEventListener("click", async function (e) {
        const button = e.target.closest("button[data-action]");
        if (!button) return;
        const id = button.dataset.id;
        const bill = state.bills.find(function (b) { return b.id === id; });
        if (!bill) return;
        try {
            if (button.dataset.action === "pay" || button.dataset.action === "unpay") {
                const paying = button.dataset.action === "pay";
                await FS.data.setBillPaid(id, paying);
                UI.toast(paying ? "“" + bill.name + "” marked as paid." : "“" + bill.name + "” marked as unpaid.");
                await refresh();
            } else if (button.dataset.action === "delete-bill") {
                const ok = await UI.confirmDialog("Delete the bill “" + bill.name + "”? This cannot be undone.", { title: "Delete bill" });
                if (!ok) return;
                await FS.data.remove("bills", id);
                UI.toast("Bill deleted.");
                await refresh();
            }
        } catch (err) { UI.toast(err.message, "error"); }
    });

    // ---- Start -------------------------------------------------------------------------------
    resetExpenseForm();
    refresh().then(function () {
        fillBudgetInput();
        fillCategoryInputs();
        if (state.summary.income !== null) plannerForm.elements.income.value = state.summary.income;
        if (window.location.hash) {
            const target = document.getElementById(window.location.hash.slice(1));
            if (target) target.scrollIntoView();
        }
    });
    document.addEventListener("finslayy:data-changed", function () {
        refresh().then(function () { if (state.summary.income !== null && !plannerForm.elements.income.value) plannerForm.elements.income.value = state.summary.income; });
    });
});
