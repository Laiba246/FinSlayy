// Authentication layer.
//
// Local mode (config.API_BASE_URL is empty): accounts live in this browser's localStorage with
// salted PBKDF2 password hashes. This exists only so the frontend can be developed and tested
// before the backend exists. It is NOT real security, because anyone with access to the browser
// can read or edit localStorage.
//
// Remote mode (config.API_BASE_URL is set): the same functions call the backend:
//   POST /api/auth/signup  { name, email, password, monthlyIncome } -> { user: { id, name, email } }
//   POST /api/auth/login   { email, password }                      -> { user: { id, name, email } }
//   POST /api/auth/logout                                            -> 204
//   GET  /api/auth/me                                                -> { user } or 401
// The backend should keep the session in an httpOnly cookie; the browser only caches the profile.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const cfg = FS.config;
    const SESSION_KEY = cfg.STORAGE_PREFIX + "session";
    const USERS_KEY = cfg.STORAGE_PREFIX + "users";
    const SESSION_DAYS = 7;

    function AuthError(message, field, code) {
        const err = new Error(message);
        err.name = "AuthError";
        err.field = field || "form";
        err.code = code;
        return err;
    }

    const isRemote = function () { return !!cfg.API_BASE_URL; };

    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }

    function getSession() {
        const session = readJSON(SESSION_KEY, null);
        if (!session || !session.user || !session.user.id) return null;
        if (session.expiresAt && Date.now() > session.expiresAt) {
            localStorage.removeItem(SESSION_KEY);
            return null;
        }
        return session;
    }

    function getUser() { const s = getSession(); return s ? s.user : null; }
    function isAuthenticated() { return !!getSession(); }

    function startSession(user) {
        const session = {
            user: { id: user.id, name: user.name, email: user.email },
            expiresAt: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        return session.user;
    }

    // ---- Local adapter helpers ---------------------------------------------------------------
    function toB64(bytes) { return btoa(String.fromCharCode.apply(null, bytes)); }
    function fromB64(text) { return Uint8Array.from(atob(text), function (c) { return c.charCodeAt(0); }); }

    async function hashPassword(password, saltB64) {
        if (!window.crypto || !window.crypto.subtle) {
            throw AuthError("This browser blocked secure hashing. Open the site over http://localhost or https.", "form", "NO_CRYPTO");
        }
        const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
        const bits = await crypto.subtle.deriveBits(
            { name: "PBKDF2", salt: fromB64(saltB64), iterations: 100000, hash: "SHA-256" }, keyMaterial, 256);
        return toB64(new Uint8Array(bits));
    }

    // ---- Public API --------------------------------------------------------------------------
    async function signup(input) {
        const name = String(input.name || "").trim();
        const email = String(input.email || "").trim().toLowerCase();
        const income = FS.utils.parseAmount(input.monthlyIncome);
        if (!name) throw AuthError("Enter your full name.", "name");
        if (!FS.utils.isValidEmail(email)) throw AuthError("Enter a valid email address.", "email");
        if (income === null || income <= 0) throw AuthError("Enter a monthly income greater than zero.", "monthlyIncome");
        if (String(input.password || "").length < cfg.PASSWORD_MIN_LENGTH) {
            throw AuthError("Password must be at least " + cfg.PASSWORD_MIN_LENGTH + " characters.", "password");
        }

        if (isRemote()) {
            const data = await FS.http("POST", "/api/auth/signup", { name: name, email: email, password: input.password, monthlyIncome: income });
            return startSession(data.user);
        }

        const users = readJSON(USERS_KEY, []);
        if (users.some(function (u) { return u.email === email; })) {
            throw AuthError("An account with this email already exists. Try logging in.", "email", "EMAIL_TAKEN");
        }
        const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
        const user = { id: FS.utils.uid(), name: name, email: email, salt: salt, passwordHash: await hashPassword(input.password, salt), createdAt: new Date().toISOString() };
        users.push(user);
        localStorage.setItem(USERS_KEY, JSON.stringify(users));
        const profile = startSession(user);
        await FS.data.setMonthlyIncome(income, FS.utils.currentMonthKey());
        return profile;
    }

    async function login(input) {
        const email = String(input.email || "").trim().toLowerCase();
        const password = String(input.password || "");
        if (!FS.utils.isValidEmail(email)) throw AuthError("Enter a valid email address.", "email");
        if (!password) throw AuthError("Enter your password.", "password");

        if (isRemote()) {
            const data = await FS.http("POST", "/api/auth/login", { email: email, password: password });
            return startSession(data.user);
        }

        const user = readJSON(USERS_KEY, []).find(function (u) { return u.email === email; });
        const wrong = AuthError("Incorrect email or password.", "form", "BAD_CREDENTIALS");
        if (!user) throw wrong;
        if ((await hashPassword(password, user.salt)) !== user.passwordHash) throw wrong;
        return startSession(user);
    }

    async function logout() {
        if (isRemote()) { try { await FS.http("POST", "/api/auth/logout"); } catch (e) { /* still sign out locally */ } }
        localStorage.removeItem(SESSION_KEY);
    }

    // Remote mode only: confirm the cached profile with the server (cookie session).
    async function verify() {
        if (!isRemote()) return true;
        try {
            const data = await FS.http("GET", "/api/auth/me");
            startSession(data.user);
            return true;
        } catch (e) {
            if (e.status === 401) { localStorage.removeItem(SESSION_KEY); return false; }
            return true; // network trouble: keep the cached session
        }
    }

    // ---- Route guards ------------------------------------------------------------------------
    FS.auth = { signup, login, logout, verify, getSession, getUser, isAuthenticated, isRemote, AuthError };

    // Runs immediately (this script is not deferred), so protected pages never flash.
    const mode = document.documentElement.dataset.auth;
    if (mode === "required") {
        if (isAuthenticated()) {
            document.documentElement.classList.add("auth-ok");
            verify().then(function (valid) {
                if (!valid) window.location.replace(FS.routes.login);
            });
        } else window.location.replace(FS.routes.login);
    } else if (mode === "guest" && isAuthenticated()) {
        verify().then(function (valid) {
            if (valid) window.location.replace(FS.routes.dashboard);
        });
    }
})();
