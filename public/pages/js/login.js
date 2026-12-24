// Login / signup screen: tab toggle, validation, password visibility and submission.
document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const loginForm = document.querySelector("#login-form");
    const signupForm = document.querySelector("#signup-form");
    const tabs = { login: document.querySelector("#tab-login"), signup: document.querySelector("#tab-signup") };
    const panels = { login: document.querySelector("#panel-login"), signup: document.querySelector("#panel-signup") };
    const forms = { login: loginForm, signup: signupForm };

    document.querySelector("#local-mode-note").hidden = FS.auth.isRemote();
    FS.ui.initLazyLoading();

    // ---- Login / Signup toggle ---------------------------------------------------------------
    function setMode(mode, moveFocus) {
        ["login", "signup"].forEach(function (name) {
            const active = name === mode;
            panels[name].hidden = !active;
            tabs[name].setAttribute("aria-selected", String(active));
            tabs[name].tabIndex = active ? 0 : -1;
        });
        document.title = (mode === "login" ? "Log in" : "Sign up") + " - FinSlayy";
        if (moveFocus) forms[mode].querySelector("input").focus();
    }

    ["login", "signup"].forEach(function (mode) {
        tabs[mode].addEventListener("click", function () { setMode(mode, false); });
        tabs[mode].addEventListener("keydown", function (e) {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                const next = mode === "login" ? "signup" : "login";
                setMode(next, false);
                tabs[next].focus();
            }
        });
    });
    document.querySelectorAll("[data-switch]").forEach(function (button) {
        button.addEventListener("click", function () { setMode(button.dataset.switch, true); });
    });
    setMode(window.location.hash === "#signup" ? "signup" : "login", false);

    // ---- Password visibility -----------------------------------------------------------------
    document.querySelectorAll(".pw-toggle").forEach(function (button) {
        button.addEventListener("click", function () {
            const input = button.parentElement.querySelector("input");
            const show = input.type === "password";
            input.type = show ? "text" : "password";
            button.textContent = show ? "Hide" : "Show";
            button.setAttribute("aria-pressed", String(show));
            button.setAttribute("aria-label", show ? "Hide password" : "Show password");
        });
    });

    // ---- Validation --------------------------------------------------------------------------
    const rules = {
        name: function (v) { return v.trim() ? "" : "Enter your full name."; },
        email: function (v) {
            if (!v.trim()) return "Enter your email address.";
            return U.isValidEmail(v) ? "" : "Enter a valid email, like name@example.com.";
        },
        monthlyIncome: function (v) {
            const n = U.parseAmount(v);
            if (n === null) return "Enter your monthly income.";
            return n > 0 ? "" : "Income must be greater than zero.";
        },
        loginPassword: function (v) { return v ? "" : "Enter your password."; },
        password: function (v) {
            if (!v) return "Create a password.";
            return v.length >= FS.config.PASSWORD_MIN_LENGTH ? "" : "Use at least " + FS.config.PASSWORD_MIN_LENGTH + " characters.";
        },
        confirmPassword: function (v, form) {
            if (!v) return "Confirm your password.";
            return v === form.elements.password.value ? "" : "Passwords do not match.";
        }
    };

    function ruleFor(form, input) {
        if (form === loginForm && input.name === "password") return rules.loginPassword;
        return rules[input.name];
    }

    function validateInput(form, input) {
        const rule = ruleFor(form, input);
        return rule ? FS.ui.fieldError(input, rule(input.value, form)) : true;
    }

    function validateForm(form) {
        let firstBad = null;
        Array.prototype.forEach.call(form.querySelectorAll("input[name]"), function (input) {
            if (!validateInput(form, input) && !firstBad) firstBad = input;
        });
        if (firstBad) firstBad.focus();
        return !firstBad;
    }

    function showAlert(form, message) {
        const box = form.querySelector(".form-alert");
        box.textContent = message || "";
        box.hidden = !message;
    }

    [loginForm, signupForm].forEach(function (form) {
        // Validate a field when the user leaves it; clear its error as soon as they edit it.
        form.addEventListener("focusout", function (e) { if (e.target.name) validateInput(form, e.target); });
        form.addEventListener("input", function (e) {
            if (!e.target.name) return;
            showAlert(form, "");
            if (e.target.classList.contains("input-error")) validateInput(form, e.target);
            // Keep the confirm field in sync when the password changes.
            if (form === signupForm && e.target.name === "password" && form.elements.confirmPassword.value) validateInput(form, form.elements.confirmPassword);
        });
    });

    // ---- Submission --------------------------------------------------------------------------
    async function submit(form, action, busyText, payloadFn) {
        showAlert(form, "");
        if (!validateForm(form)) return;
        const button = form.querySelector('button[type="submit"]');
        const label = button.textContent;
        button.disabled = true;
        button.textContent = busyText;
        try {
            await action(payloadFn());
            window.location.replace(FS.routes.dashboard);
        } catch (err) {
            button.disabled = false;
            button.textContent = label;
            const input = err.field && form.elements[err.field];
            if (input) { FS.ui.fieldError(input, err.message); input.focus(); }
            else showAlert(form, err.message || "Something went wrong. Please try again.");
        }
    }

    loginForm.addEventListener("submit", function (e) {
        e.preventDefault();
        submit(loginForm, FS.auth.login, "Logging in…", function () {
            return { email: loginForm.elements.email.value, password: loginForm.elements.password.value };
        });
    });

    signupForm.addEventListener("submit", function (e) {
        e.preventDefault();
        submit(signupForm, FS.auth.signup, "Creating account…", function () {
            const f = signupForm.elements;
            return { name: f.name.value, email: f.email.value, monthlyIncome: f.monthlyIncome.value, password: f.password.value };
        });
    });
});
