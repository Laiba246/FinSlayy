// Shared shell for every signed-in FinSlayy page: sidebar, topbar (search + profile) and footer.
// Page-specific logic lives in pages/js/*.js and index-page scripts.

document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const el = FS.utils.el;
    const user = FS.auth.getUser();
    if (!user) return; // auth.js is already redirecting to the login page

    const currentPage = document.body.dataset.page;

    // Every screen the navigation and the search bar know about.
    // `aliases` are the words that search matches against (case-insensitive).
    const SCREENS = [
        { key: "dashboard", label: "Dashboard", url: FS.routes.dashboard, hint: "Overview, charts and upcoming bills",
          aliases: ["dashboard", "home", "overview"] },
        { key: "expenses", label: "Expenses & Budget", url: FS.routes.expenses, hint: "Expenses, budget calculator and bills",
          aliases: ["expenses", "expense", "budget", "expenses & budget", "expenses and budget", "bills", "transactions"] },
        { key: "goals", label: "Financial Goals", url: FS.routes.goals, hint: "Savings goals and progress",
          aliases: ["financial goals", "goals", "goal", "savings"] },
        { key: "chat", label: "AI Financial Assistant", url: FS.routes.chat, hint: "Ask the AI about your money",
          aliases: ["ai assistant", "ai financial assistant", "chatbot", "chat", "assistant", "ai"] }
    ];

    // ---- Sidebar -----------------------------------------------------------------------------
    function buildSidebar() {
        const sidebar = document.querySelector("#shared-sidebar");
        if (!sidebar) return;

        const menuButton = el("button", { type: "button", class: "menu-toggle", "aria-label": "Toggle navigation menu", "aria-expanded": "false", "aria-controls": "main-nav", text: "☰" });
        sidebar.appendChild(el("div", { class: "sidebar-brand" },
            el("img", { class: "logo lazy", "data-src": FS.root + "assets/images/logo.png", "data-alt": "FinSlayy logo", alt: "FinSlayy logo", width: "190", height: "95" }),
            el("p", { class: "tagline", text: "Make your money slay!" }),
            menuButton
        ));

        const list = el("ul", null, SCREENS.map(function (screen) {
            const active = screen.key === currentPage;
            return el("li", null, el("a", { href: screen.url, class: active ? "active" : false, "aria-current": active ? "page" : false, text: screen.label }));
        }));
        sidebar.appendChild(el("nav", { id: "main-nav", "aria-label": "Main navigation" }, list));

        // Bonus 2: remember whether the mobile menu was open.
        if (localStorage.getItem("finSlayyMenuState") === "open") {
            sidebar.classList.add("nav-open");
            menuButton.setAttribute("aria-expanded", "true");
        }
        menuButton.addEventListener("click", function () {
            const open = sidebar.classList.toggle("nav-open");
            menuButton.setAttribute("aria-expanded", String(open));
            localStorage.setItem("finSlayyMenuState", open ? "open" : "closed");
        });
    }

    // ---- Search (plain JavaScript matching, no AI) -----------------------------------------------
    function normalize(text) { return String(text).trim().toLowerCase().replace(/\s+/g, " "); }

    // Returns matching screens, best match first. Exact alias > starts-with > contains.
    function matchScreens(query) {
        const q = normalize(query);
        if (!q) return [];
        const hits = [];
        SCREENS.forEach(function (screen, order) {
            let best = 0;
            screen.aliases.concat([normalize(screen.label)]).forEach(function (alias) {
                if (alias === q) best = Math.max(best, 4);
                else if (alias.indexOf(q) === 0) best = Math.max(best, 3);
                else if (alias.indexOf(q) !== -1) best = Math.max(best, 2);
                else if (alias.length >= 4 && q.indexOf(alias) !== -1) best = Math.max(best, 1); // "open goals"
            });
            if (best) hits.push({ screen: screen, score: best, order: order });
        });
        hits.sort(function (a, b) { return b.score - a.score || a.order - b.order; });
        return hits.map(function (h) { return h.screen; });
    }

    function buildSearch() {
        const form = el("form", { class: "top-input", role: "search", autocomplete: "off" });
        const input = el("input", {
            type: "search", id: "site-search", name: "q", placeholder: "Search screens, e.g. budget or goals…",
            role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": "search-suggestions", "aria-label": "Search FinSlayy screens"
        });
        const box = el("ul", { id: "search-suggestions", class: "search-suggest", role: "listbox", hidden: true });
        form.appendChild(input);
        form.appendChild(box);

        let items = [];
        let active = -1;

        function close() {
            box.hidden = true;
            input.setAttribute("aria-expanded", "false");
            input.removeAttribute("aria-activedescendant");
            active = -1;
        }

        function setActive(index) {
            active = index;
            Array.prototype.forEach.call(box.children, function (li, i) { li.setAttribute("aria-selected", String(i === active)); });
            if (active >= 0) input.setAttribute("aria-activedescendant", "suggest-" + active);
            else input.removeAttribute("aria-activedescendant");
        }

        function go(screen) {
            close();
            input.value = "";
            if (screen.key === currentPage) { input.blur(); window.scrollTo(0, 0); return; }
            window.location.href = screen.url;
        }

        function render(showAllWhenEmpty) {
            const query = input.value;
            items = query.trim() ? matchScreens(query) : (showAllWhenEmpty ? SCREENS.slice() : []);
            box.textContent = "";
            active = -1;
            if (!query.trim() && !showAllWhenEmpty) { close(); return; }
            if (!items.length) {
                box.appendChild(el("li", { class: "search-empty", role: "status" },
                    "No screen found for “" + query.trim() + "”. Try Dashboard, Expenses, Budget, Goals or AI Assistant."));
            } else {
                items.forEach(function (screen, i) {
                    box.appendChild(el("li", { id: "suggest-" + i, role: "option", "aria-selected": "false",
                        onMousedown: function (e) { e.preventDefault(); go(screen); } },
                        el("span", { class: "suggest-label", text: screen.label }),
                        el("span", { class: "suggest-hint", text: screen.hint })));
                });
            }
            box.hidden = false;
            input.setAttribute("aria-expanded", "true");
        }

        input.addEventListener("input", function () { render(false); });
        input.addEventListener("focus", function () { render(true); });
        input.addEventListener("blur", close);
        input.addEventListener("keydown", function (e) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                if (box.hidden) render(true);
                if (!items.length) return;
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setActive((active + step + items.length) % items.length);
            } else if (e.key === "Escape") {
                close();
            }
        });
        form.addEventListener("submit", function (e) {
            e.preventDefault();
            if (!input.value.trim()) return;
            if (box.hidden) render(false);
            if (active >= 0 && items[active]) go(items[active]);
            else if (items.length) go(items[0]);
            // No match: the "No screen found" message stays visible.
        });
        return form;
    }

    // ---- Monthly income dialog (income changes with jobs, so it can be updated any time) -------
    async function openIncomeDialog() {
        try {
            const settings = await FS.data.getSettings();
            const month = FS.utils.currentMonthKey();
            const current = FS.finance.incomeForMonth(settings.incomeByMonth, month);
            const values = await FS.ui.formDialog({
                title: "Update monthly income",
                description: "Income can change from month to month. The amount you save applies from the chosen month onwards, until you update it again.",
                submitText: "Save income",
                fields: [
                    { name: "month", label: "Starting month", type: "month", value: month, required: true, help: "Format: YYYY-MM" },
                    { name: "amount", label: "Monthly income (Rs.)", type: "number", value: current === null ? "" : current, min: "1", step: "any", required: true }
                ],
                validate: function (v) {
                    const errors = {};
                    const amount = FS.utils.parseAmount(v.amount);
                    if (!FS.utils.isValidMonthKey(v.month)) errors.month = "Choose a valid month (YYYY-MM).";
                    if (amount === null) errors.amount = "Enter your monthly income.";
                    else if (amount <= 0) errors.amount = "Income must be greater than zero.";
                    else if (amount > FS.finance.MAX_AMOUNT) errors.amount = "That amount is too large.";
                    return errors;
                }
            });
            if (!values) return false;
            await FS.data.setMonthlyIncome(Number(values.amount), values.month);
            FS.ui.toast("Monthly income updated.");
            document.dispatchEvent(new CustomEvent("finslayy:data-changed", { detail: { type: "income" } }));
            return true;
        } catch (err) {
            FS.ui.toast(err.message || "Could not update income.", "error");
            return false;
        }
    }

    // ---- Topbar: search, notifications and the profile button -----------------------------------
    function buildProfile() {
        const wrap = el("div", { class: "profile" });
        const button = el("button", {
            type: "button", class: "profile-btn", id: "profile-button", "aria-haspopup": "menu", "aria-expanded": "false",
            "aria-controls": "profile-menu", "aria-label": "Open profile menu for " + user.name,
            text: FS.utils.firstInitial(user.name, user.email) // generated from the signed-in user's name
        });
        const menu = el("div", { class: "profile-menu", id: "profile-menu", role: "menu", hidden: true },
            el("div", { class: "profile-info" },
                el("strong", { id: "profile-name", text: user.name }),
                el("span", { id: "profile-email", text: user.email })),
            el("button", { type: "button", class: "menu-item", role: "menuitem", text: "Update monthly income",
                onClick: function () { closeMenu(); openIncomeDialog(); } }),
            el("button", { type: "button", class: "menu-item logout", role: "menuitem", id: "logout-button", text: "Log out",
                onClick: async function () { await FS.auth.logout(); window.location.replace(FS.routes.login); } })
        );

        function closeMenu() { menu.hidden = true; button.setAttribute("aria-expanded", "false"); }
        function openMenu() { menu.hidden = false; button.setAttribute("aria-expanded", "true"); menu.querySelector(".menu-item").focus(); }

        button.addEventListener("click", function () { if (menu.hidden) openMenu(); else closeMenu(); });
        document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) closeMenu(); });
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && !menu.hidden) { closeMenu(); button.focus(); }
        });
        wrap.appendChild(button);
        wrap.appendChild(menu);
        return wrap;
    }

    function buildTopbar() {
        const container = document.querySelector("#shared-topbar");
        if (!container) return;
        container.appendChild(el("div", { class: "topbar" },
            buildSearch(),
            el("div", { class: "topbar-right" },
                el("a", { class: "bell", href: FS.routes.expenses + "#bills", title: "View upcoming bills", "aria-label": "View upcoming bills", text: "🔔" }),
                buildProfile())
        ));
    }

    function buildFooter() {
        const container = document.querySelector("#shared-footer");
        if (!container) return;
        container.appendChild(el("footer", { class: "site-footer" },
            el("p", { text: "© 2026 FinSlayy. Manage your money with confidence." })));
    }

    // Skip link for keyboard users.
    const main = document.querySelector("main");
    if (main) {
        main.id = main.id || "main-content";
        document.body.insertBefore(el("a", { class: "skip-link", href: "#" + main.id, text: "Skip to main content" }), document.body.firstChild);
    }

    buildSidebar();
    buildTopbar();
    buildFooter();
    FS.ui.initLazyLoading();
    FS.shell = { openIncomeDialog: openIncomeDialog, matchScreens: matchScreens, SCREENS: SCREENS };

    // Remote mode: confirm the server session is still valid.
    FS.auth.verify().then(function (ok) { if (!ok) window.location.replace(FS.routes.login); });
});
