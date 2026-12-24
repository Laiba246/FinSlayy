// Reusable UI helpers: field errors, toasts, confirm / form dialogs and lazy image loading.
(function () {
    const FS = (window.FinSlayy = window.FinSlayy || {});
    const el = FS.utils.el;

    // Show or clear an error under a form field. Returns true when there is no error.
    function fieldError(input, message) {
        const wrap = input.closest(".form-field") || input.parentElement;
        let err = wrap.querySelector(".field-error");
        if (!err) {
            err = el("small", { class: "field-error" });
            wrap.appendChild(err);
        }
        if (!err.id) err.id = (input.id || input.name || "field") + "-error";
        err.textContent = message || "";
        input.classList.toggle("input-error", !!message);
        if (message) {
            input.setAttribute("aria-invalid", "true");
            input.setAttribute("aria-describedby", err.id);
        } else {
            input.removeAttribute("aria-invalid");
            input.removeAttribute("aria-describedby");
        }
        return !message;
    }

    // Apply an errors object ({ fieldName: message }) to the inputs of a form. Focuses the first error.
    function showFormErrors(form, errors) {
        let first = null;
        Array.prototype.forEach.call(form.elements, function (input) {
            if (!input.name) return;
            const message = errors[input.name] || "";
            fieldError(input, message);
            if (message && !first) first = input;
        });
        if (first) first.focus();
        return !first;
    }

    function clearFormErrors(form) { showFormErrors(form, {}); }

    function formValues(form) {
        const values = {};
        Array.prototype.forEach.call(form.elements, function (input) {
            if (!input.name) return;
            values[input.name] = input.type === "checkbox" ? input.checked : input.value;
        });
        return values;
    }

    function toast(message, type) {
        let region = document.querySelector("#toast-region");
        if (!region) {
            region = el("div", { id: "toast-region", class: "toast-region", role: "status", "aria-live": "polite" });
            document.body.appendChild(region);
        }
        const item = el("div", { class: "toast toast-" + (type || "info"), text: message });
        region.appendChild(item);
        setTimeout(function () { item.remove(); }, 4000);
    }

    function openDialog(dialog) {
        document.body.appendChild(dialog);
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
    }

    // Resolves true / false. Used before destructive actions.
    function confirmDialog(message, options) {
        const opts = options || {};
        return new Promise(function (resolve) {
            let answer = false;
            const dialog = el("dialog", { class: "modal", "aria-labelledby": "confirm-title" },
                el("h2", { id: "confirm-title", text: opts.title || "Please confirm" }),
                el("p", { text: message }),
                el("div", { class: "modal-actions" },
                    el("button", { type: "button", class: "btn btn-outline", text: "Cancel", onClick: function () { dialog.close(); } }),
                    el("button", { type: "button", class: "btn btn-danger", text: opts.confirmText || "Delete", onClick: function () { answer = true; dialog.close(); } })
                )
            );
            dialog.addEventListener("close", function () { dialog.remove(); resolve(answer); });
            openDialog(dialog);
        });
    }

    // Generic form dialog. fields: [{ name, label, type, value, min, step, help, required, placeholder }]
    // validate(values) returns { fieldName: message }. Resolves with the values, or null if cancelled.
    function formDialog(options) {
        return new Promise(function (resolve) {
            let result = null;
            const form = el("form", { novalidate: true });
            options.fields.forEach(function (f, index) {
                const id = "dlg-" + f.name + "-" + index;
                const input = el("input", {
                    id: id, name: f.name, type: f.type || "text", value: f.value === undefined || f.value === null ? "" : f.value,
                    min: f.min, step: f.step, placeholder: f.placeholder, inputmode: f.inputmode, pattern: f.pattern,
                    required: f.required, autocomplete: "off"
                });
                form.appendChild(el("div", { class: "form-field" },
                    el("label", { for: id, text: f.label }),
                    input,
                    f.help ? el("small", { class: "help-text", text: f.help }) : null,
                    el("small", { class: "field-error" })
                ));
            });
            const dialog = el("dialog", { class: "modal", "aria-labelledby": "form-dialog-title" },
                el("h2", { id: "form-dialog-title", text: options.title }),
                options.description ? el("p", { class: "muted", text: options.description }) : null,
                form,
                el("div", { class: "modal-actions" },
                    el("button", { type: "button", class: "btn btn-outline", text: "Cancel", onClick: function () { dialog.close(); } }),
                    el("button", { type: "submit", class: "btn", text: options.submitText || "Save" })
                )
            );
            // The submit button sits outside <form> for layout, so wire it to the form explicitly.
            const submit = dialog.querySelector('button[type="submit"]');
            submit.setAttribute("form", "dlg-form");
            form.id = "dlg-form";
            form.addEventListener("submit", function (e) {
                e.preventDefault();
                const values = formValues(form);
                const errors = options.validate ? options.validate(values) : {};
                if (!showFormErrors(form, errors)) return;
                result = values;
                dialog.close();
            });
            dialog.addEventListener("close", function () { dialog.remove(); resolve(result); });
            openDialog(dialog);
        });
    }

    // Loads <img class="lazy" data-src> images once they are near the visible window.
    // Kept as a generic helper so any future image asset can opt in by using the same markup.
    function lazyLoadImages() {
        document.querySelectorAll("img.lazy").forEach(function (img) {
            if (img.offsetTop < (window.innerHeight + window.pageYOffset) && img.dataset.src) {
                img.src = img.dataset.src;
                if (img.dataset.alt) img.alt = img.dataset.alt;
                img.classList.remove("lazy");
            }
        });
    }

    function initLazyLoading() {
        lazyLoadImages();
        document.addEventListener("scroll", lazyLoadImages, { passive: true });
        window.addEventListener("resize", lazyLoadImages);
        window.addEventListener("orientationchange", lazyLoadImages);
    }

    FS.ui = { fieldError, showFormErrors, clearFormErrors, formValues, toast, confirmDialog, formDialog, lazyLoadImages, initLazyLoading };
})();
