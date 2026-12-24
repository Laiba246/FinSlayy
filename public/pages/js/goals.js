// Financial Goals: add, edit, delete and update the saved amount of savings goals.
// Goal documents are shaped for MongoDB:
//   { id, userId, name, targetAmount, savedAmount, targetDate, description, createdAt, updatedAt }

document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const el = U.el;
    const F = FS.finance;
    const UI = FS.ui;
    const $ = function (selector) { return document.querySelector(selector); };

    const form = $("#goal-form");
    const message = $("#goal-message");
    const list = $("#goal-list");
    const state = { goals: [], editingId: null };
    const STATUS_LABELS = { "completed": "Completed", "in-progress": "In progress", "not-started": "Not started", "overdue": "Overdue" };

    function setStatus(text, isError) {
        message.textContent = text || "";
        message.classList.toggle("error", !!isError);
    }

    async function refresh() {
        try {
            state.goals = await FS.data.list("goals");
            render();
        } catch (err) { UI.toast(err.message || "Could not load your goals.", "error"); }
    }

    // ---- Form (add / edit) ---------------------------------------------------------------------
    function resetForm() {
        form.reset();
        UI.clearFormErrors(form);
        state.editingId = null;
        form.elements.targetDate.min = U.todayISO(); // new goals cannot be dated in the past
        $("#goal-form-title").textContent = "Add new goal";
        $("#goal-submit").textContent = "Save goal";
    }

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        setStatus("");
        const editing = state.editingId;
        const check = F.checkGoal(UI.formValues(form), { isNew: !editing });
        if (!UI.showFormErrors(form, check.errors)) return;
        const submit = $("#goal-submit");
        submit.disabled = true;
        try {
            if (editing) await FS.data.update("goals", editing, check.values);
            else await FS.data.create("goals", check.values);
            resetForm();
            setStatus(editing ? "Goal updated." : "Goal added.");
            await refresh();
        } catch (err) {
            if (err.fields) UI.showFormErrors(form, err.fields);
            else setStatus(err.message || "Could not save the goal.", true);
        } finally { submit.disabled = false; }
    });

    $("#goal-cancel").addEventListener("click", function () { resetForm(); setStatus(""); });

    function startEdit(goal) {
        state.editingId = goal.id;
        UI.clearFormErrors(form);
        const f = form.elements;
        f.name.value = goal.name;
        f.targetAmount.value = goal.targetAmount;
        f.savedAmount.value = goal.savedAmount;
        f.targetDate.value = goal.targetDate;
        f.targetDate.removeAttribute("min"); // an existing goal may already be past its date
        f.description.value = goal.description || "";
        $("#goal-form-title").textContent = "Edit goal";
        $("#goal-submit").textContent = "Save changes";
        setStatus("Editing “" + goal.name + "”. Save your changes or choose Cancel / Reset.");
        $("#goal-form-card").scrollIntoView({ behavior: "smooth", block: "start" });
        f.name.focus({ preventScroll: true });
    }

    // ---- Rendering -----------------------------------------------------------------------------
    function stat(label, value) {
        return el("div", null, el("dt", { text: label }), el("dd", { text: value }));
    }

    function goalCard(goal) {
        const p = F.goalProgress(goal.targetAmount, goal.savedAmount);
        const status = F.goalStatus(goal, U.todayISO());
        const percentText = U.formatPercent(p.percent);
        return el("article", { class: "card goal-card", dataset: { id: goal.id } },
            el("div", { class: "goal-head" },
                el("h2", { text: goal.name }),
                el("span", { class: "badge badge-" + status, text: STATUS_LABELS[status] })),
            goal.description ? el("p", { class: "muted goal-desc", text: goal.description }) : null,
            el("div", { class: "bar", role: "progressbar", "aria-label": goal.name + " progress", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(p.percent)) },
                el("div", { class: "bar-fill" + (p.completed ? "" : ""), style: "width:" + p.percent + "%" })),
            el("p", { class: "goal-percent", text: percentText + " saved" }),
            el("dl", { class: "goal-stats" },
                stat("Target amount", U.formatMoney(p.target)),
                stat("Current savings", U.formatMoney(p.saved)),
                stat("Remaining", U.formatMoney(p.remaining)),
                stat("Target date", U.formatDate(goal.targetDate))),
            el("div", { class: "button-row" },
                el("button", { type: "button", class: "btn btn-mint btn-sm", text: "Update saved amount", dataset: { action: "saved", id: goal.id } }),
                el("button", { type: "button", class: "btn btn-outline btn-sm", text: "Edit", dataset: { action: "edit", id: goal.id } }),
                el("button", { type: "button", class: "btn btn-danger btn-sm", text: "Delete", dataset: { action: "delete", id: goal.id } }))
        );
    }

    function render() {
        // Sort: soonest target date first, so the most urgent goals lead.
        const goals = state.goals.slice().sort(function (a, b) { return a.targetDate < b.targetDate ? -1 : a.targetDate > b.targetDate ? 1 : 0; });
        list.textContent = "";
        goals.forEach(function (goal) { list.appendChild(goalCard(goal)); });
        $("#goal-empty").hidden = goals.length > 0;

        const s = F.goalsSummary(state.goals);
        $("#sum-count").textContent = s.count;
        $("#sum-target").textContent = U.formatMoney(s.target);
        $("#sum-saved").textContent = U.formatMoney(s.saved);
        $("#sum-remaining").textContent = U.formatMoney(s.remaining);
        $("#sum-bar-fill").style.width = s.percent + "%";
        $("#sum-bar").setAttribute("aria-valuenow", String(Math.round(s.percent)));
        const done = state.goals.filter(function (g) { return F.goalProgress(g.targetAmount, g.savedAmount).completed; }).length;
        $("#sum-note").textContent = s.count
            ? U.formatPercent(s.percent) + " of your total target saved. " + done + " of " + s.count + (s.count === 1 ? " goal" : " goals") + " completed."
            : "Add a goal to start tracking your progress.";
    }

    // Event delegation: one listener for every goal card button.
    list.addEventListener("click", async function (e) {
        const button = e.target.closest("button[data-action]");
        if (!button) return;
        const goal = state.goals.find(function (g) { return g.id === button.dataset.id; });
        if (!goal) return;

        if (button.dataset.action === "edit") { startEdit(goal); return; }

        if (button.dataset.action === "delete") {
            const ok = await UI.confirmDialog("Delete the goal “" + goal.name + "”? This cannot be undone.", { title: "Delete goal" });
            if (!ok) return;
            try {
                await FS.data.remove("goals", goal.id);
                if (state.editingId === goal.id) { resetForm(); setStatus(""); }
                UI.toast("Goal deleted.");
                await refresh();
            } catch (err) { UI.toast(err.message, "error"); }
            return;
        }

        if (button.dataset.action === "saved") {
            const values = await UI.formDialog({
                title: "Update saved amount",
                description: "How much have you saved so far for “" + goal.name + "”?",
                submitText: "Update",
                fields: [{ name: "savedAmount", label: "Current saved amount (Rs.)", type: "number", value: goal.savedAmount, min: "0", step: "any", required: true }],
                validate: function (v) {
                    const n = U.parseAmount(v.savedAmount);
                    if (n === null) return { savedAmount: "Enter the amount you have saved." };
                    if (n < 0) return { savedAmount: "Saved amount cannot be negative." };
                    if (n > F.MAX_AMOUNT) return { savedAmount: "That amount is too large." };
                    return {};
                }
            });
            if (!values) return;
            try {
                await FS.data.update("goals", goal.id, { savedAmount: Number(values.savedAmount) });
                UI.toast("Saved amount updated.");
                await refresh();
            } catch (err) { UI.toast(err.message, "error"); }
        }
    });

    $("#jump-add-goal").addEventListener("click", function () { setTimeout(function () { form.elements.name.focus({ preventScroll: true }); }, 0); });

    resetForm();
    refresh();
});
