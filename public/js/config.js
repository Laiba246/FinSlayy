// FinSlayy shared configuration. Loaded first on every page.
// No secrets belong in this file: API keys (for example Gemini) must stay on the backend.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});

    FS.config = {
        // Leave empty to use the browser-local adapter (data stays in this browser only).
        // Set to your backend origin, e.g. "https://api.finslayy.app", to switch every
        // auth and data call to the REST endpoints documented in README.md.
        API_BASE_URL: (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? (window.location.protocol + "//" + window.location.hostname + ":3000") : window.location.origin,
        // Same backend origin serves authenticated finance APIs and Gemini; no API keys in the browser.
        AI_API_BASE_URL: (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? (window.location.protocol + "//" + window.location.hostname + ":3000") : window.location.origin,

        STORAGE_PREFIX: "finslayy.",
        CURRENCY: "Rs.",

        EXPENSE_CATEGORIES: [
            "Food", "Transportation", "Shopping", "Education",
            "Entertainment", "Healthcare", "Bills", "Other"
        ],
        BILL_FREQUENCIES: ["Monthly", "Weekly", "Yearly"],
        CHART_MONTHS: 6,
        PASSWORD_MIN_LENGTH: 8
    };

    // Pages live at different folder depths, so every page declares data-root on <html>.
    FS.root = document.documentElement.dataset.root || "";
    FS.routes = {
        login: FS.root + "login.html",
        dashboard: FS.root + "index.html",
        expenses: FS.root + "pages/html/expenses.html",
        goals: FS.root + "pages/html/goals.html",
        chat: FS.root + "pages/html/chat.html"
    };
})();
