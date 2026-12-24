// Chart.js helpers shared by the dashboard and the Expenses & Budget page.
// Expects markup:  <div class="chart-wrap" id="x"><canvas></canvas><p class="empty-state" hidden></p></div>
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const instances = {};
    const PALETTE = ["#7fd1ae", "#ffc0d3", "#ee7fa5", "#2a7f62", "#c9b6e8", "#ffd6a5", "#a8d8ea", "#cfd8dc"];
    const COLORS = { income: "#7fd1ae", expense: "#ee7fa5", budget: "#d8f3e6", line: "#2a7f62" };

    function setup() {
        if (!window.Chart) return false;
        Chart.defaults.font.family = '"Poppins", Arial, sans-serif';
        Chart.defaults.color = "#666666";
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) Chart.defaults.animation = false;
        return true;
    }

    // Draws (or replaces) a chart inside the wrapper. When hasData is false the canvas is hidden
    // and a friendly empty message is shown instead of an empty or fake chart.
    function mount(wrapId, config, hasData, emptyMessage) {
        const wrap = document.getElementById(wrapId);
        if (!wrap) return;
        const canvas = wrap.querySelector("canvas");
        const empty = wrap.querySelector(".empty-state");
        if (instances[wrapId]) { instances[wrapId].destroy(); delete instances[wrapId]; }
        canvas.hidden = !hasData;
        empty.hidden = hasData;
        empty.textContent = emptyMessage || "No data to show yet.";
        if (!hasData) return;
        if (!window.Chart) { canvas.hidden = true; empty.hidden = false; empty.textContent = "The chart library could not be loaded."; return; }
        config.options = Object.assign({ responsive: true, maintainAspectRatio: false }, config.options);
        instances[wrapId] = new Chart(canvas, config);
    }

    const money = function (v) { return FS.utils.formatMoney(v); };
    const moneyTooltip = { callbacks: { label: function (c) { return (c.dataset.label ? c.dataset.label + ": " : (c.label + ": ")) + money(c.parsed.y !== undefined && c.parsed.y !== null ? c.parsed.y : c.parsed); } } };
    const moneyAxis = { beginAtZero: true, ticks: { callback: function (v) { return v >= 1000 ? (v / 1000) + "k" : v; } }, grid: { color: "#eef7f2" } };
    const monthLabels = function (months) { return months.map(function (m) { return FS.utils.monthLabel(m).replace(" 20", " '"); }); };

    function incomeVsExpenses(wrapId, a) {
        const hasData = a.expenses.some(function (v) { return v > 0; });
        mount(wrapId, {
            type: "bar",
            data: { labels: monthLabels(a.months), datasets: [
                { label: "Income", data: a.income, backgroundColor: COLORS.income, borderRadius: 4 },
                { label: "Expenses", data: a.expenses, backgroundColor: COLORS.expense, borderRadius: 4 }
            ] },
            options: { plugins: { tooltip: moneyTooltip, legend: { position: "bottom" } }, scales: { y: moneyAxis, x: { grid: { display: false } } } }
        }, hasData, "Add expenses to compare them with your income.");
    }

    function monthlyExpenses(wrapId, a, type) {
        const hasData = a.expenses.some(function (v) { return v > 0; });
        const isLine = type === "line";
        mount(wrapId, {
            type: isLine ? "line" : "bar",
            data: { labels: monthLabels(a.months), datasets: [{
                label: "Expenses", data: a.expenses,
                backgroundColor: isLine ? "rgba(238,127,165,0.18)" : COLORS.expense, borderColor: COLORS.expense,
                borderRadius: 4, fill: isLine, tension: 0.3, pointBackgroundColor: COLORS.expense
            }] },
            options: { plugins: { tooltip: moneyTooltip, legend: { display: false } }, scales: { y: moneyAxis, x: { grid: { display: false } } } }
        }, hasData, "Your monthly expenses will appear here.");
    }

    function categoryDoughnut(wrapId, a) {
        const names = Object.keys(a.categories).filter(function (c) { return a.categories[c] > 0; });
        mount(wrapId, {
            type: "doughnut",
            data: { labels: names, datasets: [{ data: names.map(function (c) { return a.categories[c]; }), backgroundColor: names.map(function (c) { return PALETTE[FS.config.EXPENSE_CATEGORIES.indexOf(c)]; }), borderColor: "#ffffff", borderWidth: 2 }] },
            options: { cutout: "62%", plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: function (c) { return c.label + ": " + money(c.parsed); } } } } }
        }, names.length > 0, "No expenses this month yet.");
    }

    function budgetVsActual(wrapId, a) {
        const cats = FS.config.EXPENSE_CATEGORIES;
        const hasBudget = cats.some(function (c) { return a.categoryBudgets[c] > 0; });
        mount(wrapId, {
            type: "bar",
            data: { labels: cats, datasets: [
                { label: "Budget", data: cats.map(function (c) { return a.categoryBudgets[c]; }), backgroundColor: COLORS.income, borderRadius: 4 },
                { label: "Actual", data: cats.map(function (c) { return a.categories[c]; }), backgroundColor: COLORS.expense, borderRadius: 4 }
            ] },
            options: { plugins: { tooltip: moneyTooltip, legend: { position: "bottom" } }, scales: { y: moneyAxis, x: { grid: { display: false } } } }
        }, hasBudget, "Set category budgets to compare them with your actual spending.");
    }

    FS.charts = { ready: setup, mount, incomeVsExpenses, monthlyExpenses, categoryDoughnut, budgetVsActual };
})();
