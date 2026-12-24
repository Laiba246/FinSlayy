// AI Financial Assistant: existing chat UI connected to the server-side Gemini API.
 // Chat messages remain in the current data adapter; the backend receives bounded prior turns.
// Conversation shape: { id, title, messages: [{ id, role: "user"|"assistant", content, createdAt, failed? }] }

document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const el = U.el;
    const UI = FS.ui;
    const $ = function (s) { return document.querySelector(s); };

    const DEFAULT_TITLE = "New conversation";
    const SUGGESTIONS = ["How can I reach my goals faster?", "Where am I overspending this month?", "Can I afford a new purchase this month?"];
    const state = { chats: [], currentId: null, loading: false };

    const input = $("#chat-input");
    const sendButton = $("#chat-send");
    const win = $("#chat-window");

    const current = function () { return state.chats.find(function (c) { return c.id === state.currentId; }) || null; };

    // ---- Rendering -----------------------------------------------------------------------------
    function renderHistory() {
        const list = $("#history-list");
        list.textContent = "";
        const sorted = state.chats.slice().sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
        $("#history-empty").hidden = sorted.length > 0;
        sorted.forEach(function (chat) {
            const active = chat.id === state.currentId;
            list.appendChild(el("li", null, el("button", {
                type: "button", class: "history-item" + (active ? " active" : ""), "aria-current": active ? "true" : false,
                onClick: function () { openChat(chat.id); }
            }, el("span", { class: "history-title", text: chat.title }),
               el("span", { class: "history-date", text: U.formatDate(chat.updatedAt.slice(0, 10)) }))));
        });
    }

    function bubble(msg) {
        const isUser = msg.role === "user";
        return el("div", { class: (isUser ? "message-user" : "message-bot") + (msg.failed ? " failed" : ""), dataset: { id: msg.id } },
            el("p", { class: "msg-text", text: msg.content }),
            el("span", { class: "msg-time", text: new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + (msg.failed ? " · not delivered" : "") }));
    }

    function renderMessages() {
        const chat = current();
        const messages = chat ? chat.messages : [];
        const box = $("#messages");
        box.textContent = "";
        messages.forEach(function (m) { box.appendChild(bubble(m)); });
        $("#chat-welcome").hidden = messages.length > 0;
        $("#clear-chat").disabled = messages.length === 0;
        win.scrollTop = win.scrollHeight;
    }

    function setLoading(on) {
        state.loading = on;
        $("#typing").hidden = !on;
        sendButton.disabled = on;
        input.disabled = on;
        $("#chat-status").textContent = on ? "FinSlayy AI is thinking…" : "Your personal financial assistant";
        if (on) win.scrollTop = win.scrollHeight; else input.focus();
    }

    function showError(text, canRetry) {
        $("#chat-error-text").textContent = text;
        $("#chat-retry").hidden = !canRetry;
        $("#chat-error").hidden = !text;
    }

    function friendlyError(err) {
        if (err && err.code === "GEMINI_NOT_CONFIGURED") return "Gemini is not configured on the server. Add GEMINI_API_KEY to server/.env and restart the backend.";
        if (err && err.code === "AI_SERVER_UNREACHABLE") return "Cannot reach the AI server. Make sure the Node.js backend is running.";
        if (err && err.code === "AI_RATE_LIMIT") return "The AI assistant is receiving too many requests. Wait a moment and try again.";
        return (err && err.message) || "Something went wrong. Please try again.";
    }

    // ---- Data ----------------------------------------------------------------------------------
    async function loadChats() {
        try { state.chats = await FS.data.list("chats"); }
        catch (err) { UI.toast(err.message || "Could not load your conversations.", "error"); }
        const latest = state.chats.slice().sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; })[0];
        state.currentId = latest ? latest.id : null;
        renderHistory();
        renderMessages();
    }

    async function saveChat(chat, patch) {
        const saved = await FS.data.update("chats", chat.id, patch);
        state.chats[state.chats.findIndex(function (c) { return c.id === chat.id; })] = saved;
        return saved;
    }

    function openChat(id) {
        if (state.loading) return;
        state.currentId = id;
        showError("");
        renderHistory();
        renderMessages();
        $("#chat-history").classList.remove("open");
        $("#history-toggle").setAttribute("aria-expanded", "false");
    }

    // ---- Sending ---------------------------------------------------------------------------------
    async function send(text, retryId) {
        if (state.loading) return;
        showError("");
        try {
            let chat = current();
            if (!chat) {
                chat = await FS.data.create("chats", { title: DEFAULT_TITLE, messages: [] });
                state.chats.push(chat);
                state.currentId = chat.id;
            }
            let msgId = retryId;
            if (!retryId) {
                msgId = U.uid();
                const messages = chat.messages.concat([{ id: msgId, role: "user", content: text, createdAt: new Date().toISOString() }]);
                const title = chat.title === DEFAULT_TITLE ? (text.length > 40 ? text.slice(0, 40) + "…" : text) : chat.title;
                chat = await saveChat(chat, { messages: messages, title: title });
                input.value = "";
                autoGrow();
            }
            renderHistory();
            renderMessages();
            setLoading(true);
            try {
                const history = chat.messages
                    .filter(function (m) { return m.id !== msgId && !m.failed; })
                    .slice(-20)
                    .map(function (m) { return { role: m.role === "assistant" ? "model" : "user", content: m.content }; });
                const result = await FS.data.sendChatMessage({ conversationId: chat.id, message: text, history: history });
                const reply = result && result.reply ? String(result.reply) : "";
                if (!reply) throw new Error("The assistant returned an empty reply.");
                const messages = chat.messages.map(function (m) { return m.id === msgId ? Object.assign({}, m, { failed: false }) : m; })
                    .concat([{ id: U.uid(), role: "assistant", content: reply, createdAt: new Date().toISOString() }]);
                await saveChat(chat, { messages: messages });
            } catch (err) {
                const messages = chat.messages.map(function (m) { return m.id === msgId ? Object.assign({}, m, { failed: true }) : m; });
                await saveChat(chat, { messages: messages });
                showError(friendlyError(err), true);
            } finally {
                setLoading(false);
            }
            renderHistory();
            renderMessages();
        } catch (err) {
            setLoading(false);
            showError(friendlyError(err), false);
        }
    }

    $("#chat-form").addEventListener("submit", function (e) {
        e.preventDefault();
        const text = input.value.trim();
        if (text) send(text);
    });

    input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chat-form").requestSubmit(); }
    });

    function autoGrow() {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 140) + "px";
    }
    input.addEventListener("input", autoGrow);

    $("#chat-retry").addEventListener("click", function () {
        const chat = current();
        const failed = chat && chat.messages.slice().reverse().find(function (m) { return m.role === "user" && m.failed; });
        if (failed) send(failed.content, failed.id);
    });

    // ---- Chat controls ---------------------------------------------------------------------------
    $("#new-chat").addEventListener("click", function () {
        if (state.loading) return;
        state.currentId = null;
        showError("");
        renderHistory();
        renderMessages();
        input.focus();
    });

    $("#clear-chat").addEventListener("click", async function () {
        const chat = current();
        if (!chat || state.loading) return;
        const ok = await UI.confirmDialog("Clear all messages in this conversation?", { title: "Clear conversation", confirmText: "Clear" });
        if (!ok) return;
        try {
            await saveChat(chat, { messages: [], title: DEFAULT_TITLE });
            showError("");
            renderHistory();
            renderMessages();
            UI.toast("Conversation cleared.");
        } catch (err) { UI.toast(err.message, "error"); }
    });

    $("#history-toggle").addEventListener("click", function () {
        const open = $("#chat-history").classList.toggle("open");
        $("#history-toggle").setAttribute("aria-expanded", String(open));
    });

    SUGGESTIONS.forEach(function (text) {
        $("#suggestions").appendChild(el("button", { type: "button", class: "chip", text: text, onClick: function () { input.value = text; autoGrow(); input.focus(); } }));
    });

    loadChats();
});
