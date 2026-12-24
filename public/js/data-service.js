// Data service: the single place every page reads and writes financial data.
//
// Local mode (config.API_BASE_URL empty): data is stored per user in this browser's localStorage.
// Only records the user enters are stored; nothing is pre-filled.
// Remote mode (config.API_BASE_URL set): the same methods call REST endpoints:
//   Auth: /api/auth/{signup,login,logout,me}
//   CRUD: /api/{expenses,bills,goals,chats}; /api/transactions
//   Budgets/settings: /api/budgets, /api/settings, /api/income
//   Dashboard: /api/summary, /api/analytics, /api/dashboard/summary
//   Gemini: /api/ai/chat and /api/ai/recommendations (MongoDB context loaded server-side)
// All methods are async so pages do not change when the backend is connected.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const cfg = FS.config;
    const U = FS.utils;
    const COLLECTIONS = ["expenses", "bills", "goals", "chats"];
    const isRemote = function () { return !!cfg.API_BASE_URL; };

    function ApiError(message, extra) {
        const err = new Error(message);
        err.name = "ApiError";
        Object.assign(err, extra || {});
        return err;
    }

    // Shared fetch wrapper for remote mode (also used by auth.js).
    async function http(method, path, body) {
        let res;
        try {
            res = await fetch(cfg.API_BASE_URL.replace(/\/$/, "") + path, {
                method: method,
                credentials: "include",
                headers: body === undefined ? undefined : { "Content-Type": "application/json" },
                body: body === undefined ? undefined : JSON.stringify(body)
            });
        } catch (e) {
            throw ApiError("Could not reach the server. Check your connection and try again.", { code: "NETWORK" });
        }
        let payload = null;
        try { payload = await res.json(); } catch (e) { /* empty body */ }
        if (!res.ok) {
            throw ApiError((payload && payload.message) || "Request failed (" + res.status + ").", { status: res.status, code: payload && payload.code, fields: payload && payload.errors });
        }
        return payload;
    }
    FS.http = http;

    // ---- Local storage engine ----------------------------------------------------------------
    function storeKey() {
        const user = FS.auth && FS.auth.getUser();
        if (!user) throw ApiError("You are not signed in.", { status: 401 });
        return cfg.STORAGE_PREFIX + "data." + user.id;
    }

    function emptyStore() {
        return { expenses: [], bills: [], goals: [], chats: [], settings: { monthlyBudget: null, categoryBudgets: {}, incomeByMonth: {} } };
    }

    function load() {
        const base = emptyStore();
        try {
            const raw = localStorage.getItem(storeKey());
            if (!raw) return base;
            const saved = JSON.parse(raw);
            COLLECTIONS.forEach(function (c) { if (Array.isArray(saved[c])) base[c] = saved[c]; });
            base.settings = Object.assign(base.settings, saved.settings || {});
            return base;
        } catch (e) {
            if (e && e.name === "ApiError") throw e;
            return base;
        }
    }

    function save(store) {
        try { localStorage.setItem(storeKey(), JSON.stringify(store)); }
        catch (e) { throw ApiError("Could not save. Browser storage may be full or disabled.", { code: "STORAGE" }); }
    }

    // Server-side style validation so bad data cannot be stored even if the UI is bypassed.
    function validateFor(collection, data, isNew) {
        const F = FS.finance;
        let check = null;
        if (collection === "expenses") check = F.checkExpense(data);
        if (collection === "bills") check = F.checkBill(data);
        if (collection === "goals") check = F.checkGoal(data, { isNew: isNew });
        if (!check) return data;
        if (F.hasErrors(check.errors)) throw ApiError("Some fields are invalid.", { code: "VALIDATION", fields: check.errors });
        return Object.assign({}, data, check.values);
    }

    function checkCollection(name) {
        if (COLLECTIONS.indexOf(name) === -1) throw ApiError("Unknown collection: " + name);
    }

    // ---- Collections -------------------------------------------------------------------------
    async function list(collection) {
        checkCollection(collection);
        if (isRemote()) return http("GET", "/api/" + collection);
        return load()[collection].slice();
    }

    async function create(collection, data) {
        checkCollection(collection);
        if (isRemote()) return http("POST", "/api/" + collection, data);
        const store = load();
        const now = new Date().toISOString();
        const item = Object.assign({}, validateFor(collection, data, true), {
            id: U.uid(), userId: FS.auth.getUser().id, createdAt: now, updatedAt: now
        });
        store[collection].push(item);
        save(store);
        return item;
    }

    async function update(collection, id, patch) {
        checkCollection(collection);
        if (isRemote()) return http("PATCH", "/api/" + collection + "/" + encodeURIComponent(id), patch);
        const store = load();
        const index = store[collection].findIndex(function (item) { return item.id === id; });
        if (index === -1) throw ApiError("That record no longer exists.", { status: 404 });
        const merged = Object.assign({}, store[collection][index], patch);
        const item = Object.assign({}, validateFor(collection, merged, false), { id: id, userId: merged.userId, createdAt: merged.createdAt, updatedAt: new Date().toISOString() });
        store[collection][index] = item;
        save(store);
        return item;
    }

    async function remove(collection, id) {
        checkCollection(collection);
        if (isRemote()) { await http("DELETE", "/api/" + collection + "/" + encodeURIComponent(id)); return true; }
        const store = load();
        const before = store[collection].length;
        store[collection] = store[collection].filter(function (item) { return item.id !== id; });
        if (store[collection].length === before) throw ApiError("That record no longer exists.", { status: 404 });
        save(store);
        return true;
    }

    // Marking a recurring bill paid also schedules the next occurrence (once).
    async function setBillPaid(id, paid) {
        if (isRemote()) return http("POST", "/api/bills/" + encodeURIComponent(id) + "/pay", { paid: !!paid });
        const store = load();
        const bill = store.bills.find(function (b) { return b.id === id; });
        if (!bill) throw ApiError("That bill no longer exists.", { status: 404 });
        bill.status = paid ? "paid" : "pending";
        bill.paidDate = paid ? U.todayISO() : null;
        bill.updatedAt = new Date().toISOString();
        if (paid && bill.recurring && !bill.nextGenerated) {
            const now = bill.updatedAt;
            store.bills.push({
                id: U.uid(), userId: bill.userId, name: bill.name, amount: bill.amount, category: bill.category,
                dueDate: U.nextDueDate(bill.dueDate, bill.frequency, bill.anchorDay), status: "pending",
                recurring: true, frequency: bill.frequency, anchorDay: bill.anchorDay, paidDate: null, nextGenerated: false,
                createdAt: now, updatedAt: now
            });
            bill.nextGenerated = true;
        }
        save(store);
        return bill;
    }

    // ---- Settings, income, summaries ---------------------------------------------------------
    async function getSettings() {
        if (isRemote()) return http("GET", "/api/settings");
        return load().settings;
    }

    async function saveSettings(patch) {
        if (isRemote()) return http("PATCH", "/api/settings", patch);
        const store = load();
        if ("monthlyBudget" in patch) {
            const v = patch.monthlyBudget === null ? null : Number(patch.monthlyBudget);
            if (v !== null && (!isFinite(v) || v < 0 || v > FS.finance.MAX_AMOUNT)) throw ApiError("Monthly budget must be zero or more.", { code: "VALIDATION", fields: { monthlyBudget: "Enter a valid amount." } });
            store.settings.monthlyBudget = v;
        }
        if (patch.categoryBudgets) {
            const clean = {};
            Object.keys(patch.categoryBudgets).forEach(function (name) {
                const v = Number(patch.categoryBudgets[name]);
                if (cfg.EXPENSE_CATEGORIES.indexOf(name) === -1) return;
                if (!isFinite(v) || v < 0 || v > FS.finance.MAX_AMOUNT) throw ApiError("Category budgets must be zero or more.", { code: "VALIDATION", fields: { [name]: "Enter a valid amount." } });
                if (v > 0) clean[name] = v;
            });
            store.settings.categoryBudgets = clean;
        }
        save(store);
        return store.settings;
    }

    // Income can change month to month. The value applies from `month` onwards until changed again.
    async function setMonthlyIncome(amount, month) {
        const value = Number(amount);
        const key = month || U.currentMonthKey();
        if (!isFinite(value) || value <= 0 || value > FS.finance.MAX_AMOUNT) throw ApiError("Monthly income must be greater than zero.", { code: "VALIDATION", fields: { amount: "Enter an amount greater than zero." } });
        if (!U.isValidMonthKey(key)) throw ApiError("Choose a valid month.", { code: "VALIDATION", fields: { month: "Use the format YYYY-MM." } });
        if (isRemote()) return http("PUT", "/api/income", { month: key, amount: value });
        const store = load();
        store.settings.incomeByMonth[key] = value;
        save(store);
        return store.settings;
    }

    async function getSummary(month) {
        const key = month || U.currentMonthKey();
        if (isRemote()) return http("GET", "/api/summary?month=" + encodeURIComponent(key));
        const store = load();
        return FS.finance.buildSummary({ month: key, expenses: store.expenses, goals: store.goals, settings: store.settings });
    }

    async function getAnalytics(month) {
        const key = month || U.currentMonthKey();
        if (isRemote()) return http("GET", "/api/analytics?month=" + encodeURIComponent(key) + "&months=" + cfg.CHART_MONTHS);
        const store = load();
        return FS.finance.buildAnalytics({ month: key, months: cfg.CHART_MONTHS, expenses: store.expenses, settings: store.settings });
    }

    // ---- AI: calls the separate Node/Gemini API; the Gemini key never reaches this file -------
    async function aiHttp(path, body) {
        if (!cfg.AI_API_BASE_URL) throw ApiError("AI backend URL is not configured.", { code: "BACKEND_NOT_CONFIGURED" });
        let response;
        try {
            response = await fetch(cfg.AI_API_BASE_URL.replace(/\/$/, "") + path, {
                method: "POST", credentials: "include",
                headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
            });
        } catch (e) {
            throw ApiError("Could not reach the AI server. Start the backend and try again.", { code: "AI_SERVER_UNREACHABLE" });
        }
        let payload = {};
        try { payload = await response.json(); } catch (e) { /* handled below */ }
        if (!response.ok) throw ApiError(payload.message || "The AI request failed.", { status: response.status, code: payload.code || "AI_REQUEST_FAILED" });
        return payload;
    }

    // Financial context is now loaded exclusively by the authenticated backend from MongoDB.
    async function getAIContext() { return null; }

    async function getRecommendations() {
        return aiHttp("/api/ai/recommendations", {});
    }

    async function sendChatMessage(input) {
        return aiHttp("/api/ai/chat", {
            conversationId: input.conversationId,
            message: input.message
        });
    }

    FS.data = { list, create, update, remove, setBillPaid, getSettings, saveSettings, setMonthlyIncome, getSummary, getAnalytics, getAIContext, getRecommendations, sendChatMessage, isRemote };
})();
