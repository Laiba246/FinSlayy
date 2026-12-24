// Small reusable helpers: DOM creation, money, dates and ids.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    // el("button", { class: "btn", text: "Save", onClick: fn }, child1, child2)
    // Text is always inserted with textContent, never innerHTML.
    function el(tag, props) {
        const node = document.createElement(tag);
        Object.keys(props || {}).forEach(function (name) {
            const value = props[name];
            if (value === undefined || value === null || value === false) return;
            if (name === "class") node.className = value;
            else if (name === "text") node.textContent = value;
            else if (name === "value") node.value = value;
            else if (name === "dataset") Object.assign(node.dataset, value);
            else if (/^on[A-Z]/.test(name) && typeof value === "function") node.addEventListener(name.slice(2).toLowerCase(), value);
            else node.setAttribute(name, value === true ? "" : value);
        });
        const children = Array.prototype.slice.call(arguments, 2);
        (function append(list) {
            list.forEach(function (child) {
                if (child === null || child === undefined || child === false) return;
                if (Array.isArray(child)) append(child);
                else node.appendChild(child.nodeType ? child : document.createTextNode(String(child)));
            });
        })(children);
        return node;
    }

    function formatMoney(value) {
        const n = Number(value);
        if (value === null || value === undefined || value === "" || !isFinite(n)) return "—";
        const text = new Intl.NumberFormat("en-US", {
            minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
            maximumFractionDigits: 2
        }).format(Math.abs(n));
        return (n < 0 ? "-" : "") + FS.config.CURRENCY + " " + text;
    }

    function formatPercent(value) {
        const n = Number(value);
        if (!isFinite(n)) return "0%";
        return (Math.round(n * 10) / 10) + "%";
    }

    // Returns a finite number, or null for blank / non-numeric input.
    function parseAmount(raw) {
        if (raw === null || raw === undefined || String(raw).trim() === "") return null;
        const n = Number(raw);
        return isFinite(n) ? n : null;
    }

    function pad(n) { return String(n).padStart(2, "0"); }

    // Dates are handled as "YYYY-MM-DD" strings in local time to avoid timezone shifts.
    function todayISO() {
        const d = new Date();
        return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    }

    function isValidISODate(text) {
        if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
        const p = text.split("-").map(Number);
        const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
        return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
    }

    function isValidMonthKey(text) {
        return typeof text === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(text);
    }

    function formatDate(iso) {
        if (!isValidISODate(iso)) return "—";
        const p = iso.split("-").map(Number);
        return p[2] + " " + MONTH_NAMES[p[1] - 1] + " " + p[0];
    }

    function monthKey(iso) { return String(iso).slice(0, 7); }
    function currentMonthKey() { return todayISO().slice(0, 7); }

    function monthLabel(key) {
        const p = key.split("-").map(Number);
        return MONTH_NAMES[p[1] - 1] + " " + p[0];
    }

    function shiftMonth(key, delta) {
        const p = key.split("-").map(Number);
        const index = p[0] * 12 + (p[1] - 1) + delta;
        return Math.floor(index / 12) + "-" + pad((index % 12) + 1);
    }

    // The last `count` month keys ending at `endKey`, oldest first.
    function lastMonths(endKey, count) {
        const list = [];
        for (let i = count - 1; i >= 0; i--) list.push(shiftMonth(endKey, -i));
        return list;
    }

    function daysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }

    // Next due date for a recurring bill. anchorDay keeps "31st" bills from drifting to the 28th.
    function nextDueDate(iso, frequency, anchorDay) {
        const p = iso.split("-").map(Number);
        const freq = String(frequency || "Monthly").toLowerCase();
        if (freq === "weekly") {
            const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 7));
            return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
        }
        const monthsToAdd = freq === "yearly" ? 12 : 1;
        const target = shiftMonth(iso.slice(0, 7), monthsToAdd).split("-").map(Number);
        const day = Math.min(anchorDay || p[2], daysInMonth(target[0], target[1]));
        return target[0] + "-" + pad(target[1]) + "-" + pad(day);
    }

    function uid() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }

    function isValidEmail(text) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(text).trim()); }

    function firstInitial(name, fallback) {
        const source = String(name || "").trim() || String(fallback || "").trim();
        const first = Array.from(source)[0];
        return first ? first.toUpperCase() : "?";
    }

    FS.utils = {
        el, formatMoney, formatPercent, parseAmount, todayISO, isValidISODate, isValidMonthKey,
        formatDate, monthKey, currentMonthKey, monthLabel, shiftMonth, lastMonths, nextDueDate,
        uid, isValidEmail, firstInitial, MONTH_NAMES
    };
})();
