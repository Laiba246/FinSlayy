// Dashboard: every figure comes from the data service (browser storage now, backend APIs later).
document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const el = U.el;
    const user = FS.auth.getUser();
    if (!user) return;

    const statList = document.querySelector("#stat-list");
    const billList = document.querySelector("#bill-list");
    const billEmpty = document.querySelector("#bill-empty");
    const aiBody = document.querySelector("#ai-recommendation-body");
    const MAX_BILLS = 5;

    document.querySelector("#dashboard-subtitle").textContent =
        "Welcome back, " + user.name.trim().split(/\s+/)[0] + ". Here's your financial overview of " + U.monthLabel(U.currentMonthKey()) + ".";

    // ---- Summary cards -----------------------------------------------------------------------
    function statCard(opts) {
        return el("article", { class: "card stat", id: opts.id },
            el("h2", { class: "stat-label", text: opts.label }),
            el("p", { class: "stat-value" + (opts.empty ? " is-empty" : "") + (opts.negative ? " stat-negative" : ""), text: opts.value }),
            el("p", { class: "stat-hint", text: opts.hint }),
            opts.action ? el("button", { type: "button", class: "link-button", text: opts.action.label, onClick: opts.action.run }) : null
        );
    }

    function renderStats(s) {
        statList.textContent = "";
        const noIncome = s.income === null;
        statList.appendChild(statCard({
            id: "stat-income", label: "Total Income", value: noIncome ? "Not set" : U.formatMoney(s.income), empty: noIncome,
            hint: noIncome ? "Add your monthly income to see your balance." : "Monthly income for " + U.monthLabel(s.month),
            action: { label: noIncome ? "Add income" : "Update", run: function () { FS.shell.openIncomeDialog(); } }
        }));
        statList.appendChild(statCard({
            id: "stat-expenses", label: "Total Expenses", value: U.formatMoney(s.totalExpenses), empty: s.expenseCount === 0,
            hint: s.expenseCount === 0 ? "No expenses recorded this month." : s.expenseCount + (s.expenseCount === 1 ? " expense" : " expenses") + " this month"
        }));
        statList.appendChild(statCard({
            id: "stat-balance", label: "Available Balance", value: noIncome ? "—" : U.formatMoney(s.availableBalance), empty: noIncome,
            negative: !noIncome && s.availableBalance < 0,
            hint: noIncome ? "Needs your monthly income." : "Income minus expenses this month"
        }));
        statList.appendChild(statCard({
            id: "stat-savings", label: "Total Savings", value: U.formatMoney(s.totalSavings), empty: s.goalCount === 0,
            hint: s.goalCount === 0 ? "No savings goals yet." : "Saved across " + s.goalCount + (s.goalCount === 1 ? " goal" : " goals")
        }));
    }

    // ---- Upcoming bills ----------------------------------------------------------------------
    function renderBills(bills) {
        const today = U.todayISO();
        const upcoming = bills
            .filter(function (b) { return b.status !== "paid"; })
            .sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0; });
        billList.textContent = "";
        billEmpty.hidden = upcoming.length > 0;
        if (!upcoming.length) {
            billEmpty.textContent = bills.length ? "All your bills are paid. Nice work!" : "No upcoming bills. Add one in Expenses & Budget.";
            return;
        }
        upcoming.slice(0, MAX_BILLS).forEach(function (bill) {
            const status = FS.finance.billStatus(bill, today);
            billList.appendChild(el("li", null,
                el("span", null,
                    el("span", { class: "bill-name", text: bill.name }),
                    el("span", { class: "due", text: "Due: " + U.formatDate(bill.dueDate) })),
                el("span", { class: "bill-side" },
                    el("span", { text: U.formatMoney(bill.amount) }),
                    el("br"),
                    el("span", { class: "badge badge-" + status, text: status === "overdue" ? "Overdue" : "Pending" }))
            ));
        });
        if (upcoming.length > MAX_BILLS) {
            billList.appendChild(el("li", null, el("a", { href: FS.routes.expenses + "#bills", text: "+" + (upcoming.length - MAX_BILLS) + " more bills" })));
        }
    }

    // ---- AI recommendations (Gemini integration comes in a later phase) --------------------------
    function renderRecommendations(result) {
        aiBody.textContent = "";
        const list = (result && result.recommendations) || [];
        if (!list.length) {
            aiBody.appendChild(el("p", { class: "muted", id: "ai-placeholder",
                text: "Personalized recommendations will appear here once the AI assistant is connected and you have some financial activity." }));
            aiBody.appendChild(el("a", { class: "btn btn-outline", href: FS.routes.chat, text: "Open AI Assistant" }));
            return;
        }
        list.forEach(function (item) {
            aiBody.appendChild(el("div", { class: "tip-item" },
                item.title ? el("strong", { text: item.title }) : null,
                el("p", { text: item.text || "" })));
        });
    }

    // ---- Loading -----------------------------------------------------------------------------
    async function load() {
        const month = U.currentMonthKey();
        try {
            const results = await Promise.all([
                FS.data.getSummary(month), FS.data.getAnalytics(month), FS.data.list("bills")
            ]);
            renderStats(results[0]);
            renderBills(results[2]);
            document.querySelector("#category-month").textContent = "(" + U.monthLabel(month) + ")";
            if (FS.charts.ready()) {
                FS.charts.incomeVsExpenses("chart-income-expenses", results[1]);
                FS.charts.monthlyExpenses("chart-monthly-expenses", results[1], "line");
                FS.charts.categoryDoughnut("chart-category", results[1]);
            }
            // Dashboard insights are generated by the same Gemini service as chat.
            try { renderRecommendations(await FS.data.getRecommendations()); }
            catch (aiError) {
                aiBody.textContent = "";
                aiBody.appendChild(el("p", { class: "muted", text: aiError.message || "AI recommendations are temporarily unavailable." }));
                aiBody.appendChild(el("a", { class: "btn btn-outline", href: FS.routes.chat, text: "Open AI Assistant" }));
            }
        } catch (err) {
            FS.ui.toast(err.message || "Could not load your dashboard.", "error");
        }
    }

    load();
    document.addEventListener("finslayy:data-changed", load);
});
