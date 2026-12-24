
// AI Financial Assistant: existing chat UI connected to the server-side Gemini API.
// Conversation shape: { id, title, messages: [{ id, role, content, createdAt, failed? }] }

document.addEventListener("DOMContentLoaded", function () {
    const FS = window.FinSlayy;
    const U = FS.utils;
    const el = U.el;
    const UI = FS.ui;
    const $ = function (s) { return document.querySelector(s); };

    const DEFAULT_TITLE = "New conversation";
    const SUGGESTIONS = [
        "How can I reach my goals faster?",
        "Where am I overspending this month?",
        "Can I afford a new purchase this month?"
    ];

    const state = { chats: [], currentId: null, loading: false };

    const input = $("#chat-input");
    const sendButton = $("#chat-send");
    const win = $("#chat-window");

    const current = function () {
        return state.chats.find(function (c) {
            return c.id === state.currentId;
        }) || null;
    };

    // ---- Safe date helpers ----------------------------------------------------------------------

    function validDate(value) {
        if (!value) return null;

        const date = new Date(value);

        return Number.isNaN(date.getTime()) ? null : date;
    }

    function dateValue(value) {
        const date = validDate(value);
        return date ? date.getTime() : 0;
    }

    function formatHistoryDate(value) {
        if (!value) return "";

        const datePart = typeof value === "string" ? value.slice(0, 10) : "";

        if (U.isValidISODate(datePart)) {
            return U.formatDate(datePart);
        }

        const date = validDate(value);
        if (!date) return "";

        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");

        return U.formatDate(year + "-" + month + "-" + day);
    }

    function formatMessageTime(value) {
        const date = validDate(value);

        if (!date) return "";

        return date.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    // ---- Safe Markdown rendering ----------------------------------------------------------------
    // Creates DOM elements instead of inserting AI text as HTML.

    function appendInlineMarkdown(parent, text) {
        const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
        let lastIndex = 0;
        let match;

        while ((match = pattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parent.appendChild(document.createTextNode(
                    text.slice(lastIndex, match.index)
                ));
            }

            const token = match[0];
            let node;

            if (token.startsWith("**") || token.startsWith("__")) {
                node = document.createElement("strong");
                node.textContent = token.slice(2, -2);
            } else if (token.startsWith("`")) {
                node = document.createElement("code");
                node.textContent = token.slice(1, -1);
            } else {
                node = document.createElement("em");
                node.textContent = token.slice(1, -1);
            }

            parent.appendChild(node);
            lastIndex = pattern.lastIndex;
        }

        if (lastIndex < text.length) {
            parent.appendChild(document.createTextNode(text.slice(lastIndex)));
        }
    }

    function renderMarkdown(container, content) {
        const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");

        let paragraph = [];
        let list = null;
        let codeLines = [];
        let insideCode = false;

        function flushParagraph() {
            if (!paragraph.length) return;

            const p = document.createElement("p");
            appendInlineMarkdown(p, paragraph.join(" "));
            container.appendChild(p);
            paragraph = [];
        }

        function flushList() {
            if (!list) return;

            container.appendChild(list);
            list = null;
        }

        function flushCode() {
            const pre = document.createElement("pre");
            const code = document.createElement("code");

            code.textContent = codeLines.join("\n");
            pre.appendChild(code);
            container.appendChild(pre);

            codeLines = [];
        }

        lines.forEach(function (line) {
            if (line.trim().startsWith("```")) {
                flushParagraph();
                flushList();

                if (insideCode) {
                    flushCode();
                    insideCode = false;
                } else {
                    insideCode = true;
                }

                return;
            }

            if (insideCode) {
                codeLines.push(line);
                return;
            }

            if (!line.trim()) {
                flushParagraph();
                flushList();
                return;
            }

            const heading = line.match(/^(#{1,3})\s+(.+)$/);

            if (heading) {
                flushParagraph();
                flushList();

                const h = document.createElement("h" + heading[1].length);
                appendInlineMarkdown(h, heading[2]);
                container.appendChild(h);
                return;
            }

            if (/^\s*([-*_]\s*){3,}$/.test(line)) {
                flushParagraph();
                flushList();
                container.appendChild(document.createElement("hr"));
                return;
            }

            const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
            const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);

            if (bullet || numbered) {
                flushParagraph();

                const isNumbered = Boolean(numbered);
                const listType = isNumbered ? "ol" : "ul";

                if (!list || list.tagName.toLowerCase() !== listType) {
                    flushList();
                    list = document.createElement(listType);
                }

                const item = document.createElement("li");
                appendInlineMarkdown(item, (bullet || numbered)[1]);
                list.appendChild(item);
                return;
            }

            flushList();
            paragraph.push(line.trim());
        });

        flushParagraph();
        flushList();

        if (insideCode) {
            flushCode();
        }
    }

    // ---- Rendering ------------------------------------------------------------------------------

    function renderHistory() {
        const list = $("#history-list");
        list.textContent = "";

        const sorted = state.chats.slice().sort(function (a, b) {
            return dateValue(b.updatedAt) - dateValue(a.updatedAt);
        });

        $("#history-empty").hidden = sorted.length > 0;

        sorted.forEach(function (chat) {
            const active = chat.id === state.currentId;

            list.appendChild(el("li", null,
                el("button", {
                    type: "button",
                    class: "history-item" + (active ? " active" : ""),
                    "aria-current": active ? "true" : false,
                    onClick: function () {
                        openChat(chat.id);
                    }
                },
                    el("span", {
                        class: "history-title",
                        text: chat.title || DEFAULT_TITLE
                    }),
                    el("span", {
                        class: "history-date",
                        text: formatHistoryDate(chat.updatedAt)
                    })
                )
            ));
        });
    }

    function bubble(msg) {
        const isUser = msg.role === "user";

        const messageText = el("div", { class: "msg-text" });

        if (isUser) {
            messageText.textContent = msg.content || "";
        } else {
            renderMarkdown(messageText, msg.content);
        }

        const timeText = formatMessageTime(msg.createdAt);
        const statusText = msg.failed ? " · not delivered" : "";

        return el("div", {
            class: (isUser ? "message-user" : "message-bot") +
                (msg.failed ? " failed" : ""),
            dataset: { id: msg.id }
        },
            messageText,
            el("span", {
                class: "msg-time",
                text: timeText + statusText
            })
        );
    }

    function renderMessages() {
        const chat = current();
        const messages = chat && Array.isArray(chat.messages) ? chat.messages : [];
        const box = $("#messages");

        box.textContent = "";

        messages.forEach(function (message) {
            box.appendChild(bubble(message));
        });

        $("#chat-welcome").hidden = messages.length > 0;
        $("#clear-chat").disabled = messages.length === 0;

        win.scrollTop = win.scrollHeight;
    }

    function setLoading(on) {
        state.loading = on;
        $("#typing").hidden = !on;
        sendButton.disabled = on;
        input.disabled = on;

        $("#chat-status").textContent = on
            ? "FinSlayy AI is thinking..."
            : "Your personal financial assistant";

        if (on) {
            win.scrollTop = win.scrollHeight;
        } else {
            input.focus();
        }
    }

    function showError(text, canRetry) {
        $("#chat-error-text").textContent = text;
        $("#chat-retry").hidden = !canRetry;
        $("#chat-error").hidden = !text;
    }

    function friendlyError(err) {
        if (err && err.code === "GEMINI_NOT_CONFIGURED") {
            return "Gemini is not configured on the server. Check the server environment settings.";
        }

        if (err && err.code === "AI_SERVER_UNREACHABLE") {
            return "Cannot reach the AI server. Make sure the Node.js backend is running.";
        }

        if (err && err.code === "AI_RATE_LIMIT") {
            return "The AI assistant is receiving too many requests. Wait a moment and try again.";
        }

        return (err && err.message) || "Something went wrong. Please try again.";
    }

    // ---- Data -----------------------------------------------------------------------------------

    async function loadChats() {
        try {
            const result = await FS.data.list("chats");
            state.chats = Array.isArray(result) ? result : [];
        } catch (err) {
            state.chats = [];
            UI.toast(err.message || "Could not load your conversations.", "error");
        }

        const latest = state.chats.slice().sort(function (a, b) {
            return dateValue(b.updatedAt) - dateValue(a.updatedAt);
        })[0];

        state.currentId = latest ? latest.id : null;

        renderHistory();
        renderMessages();
    }

    async function saveChat(chat, patch) {
        const saved = await FS.data.update("chats", chat.id, patch);

        const index = state.chats.findIndex(function (c) {
            return c.id === chat.id;
        });

        if (index !== -1) {
            state.chats[index] = saved;
        }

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

    // ---- Sending --------------------------------------------------------------------------------

    async function send(text, retryId) {
        if (state.loading) return;

        showError("");

        try {
            let chat = current();

            if (!chat) {
                chat = await FS.data.create("chats", {
                    title: DEFAULT_TITLE,
                    messages: []
                });

                state.chats.push(chat);
                state.currentId = chat.id;
            }

            let msgId = retryId;

            if (!retryId) {
                msgId = U.uid();

                const messages = chat.messages.concat([{
                    id: msgId,
                    role: "user",
                    content: text,
                    createdAt: new Date().toISOString()
                }]);

                const title = chat.title === DEFAULT_TITLE
                    ? (text.length > 40 ? text.slice(0, 40) + "..." : text)
                    : chat.title;

                chat = await saveChat(chat, {
                    messages: messages,
                    title: title
                });

                input.value = "";
                autoGrow();
            }

            renderHistory();
            renderMessages();
            setLoading(true);

            try {
                const history = chat.messages
                    .filter(function (m) {
                        return m.id !== msgId && !m.failed;
                    })
                    .slice(-20)
                    .map(function (m) {
                        return {
                            role: m.role === "assistant" ? "model" : "user",
                            content: m.content
                        };
                    });

                const result = await FS.data.sendChatMessage({
                    conversationId: chat.id,
                    message: text,
                    history: history
                });

                const reply = result && result.reply
                    ? String(result.reply)
                    : "";

                if (!reply) {
                    throw new Error("The assistant returned an empty reply.");
                }

                const messages = chat.messages
                    .map(function (m) {
                        return m.id === msgId
                            ? Object.assign({}, m, { failed: false })
                            : m;
                    })
                    .concat([{
                        id: U.uid(),
                        role: "assistant",
                        content: reply,
                        createdAt: new Date().toISOString()
                    }]);

                await saveChat(chat, { messages: messages });

            } catch (err) {
                const messages = chat.messages.map(function (m) {
                    return m.id === msgId
                        ? Object.assign({}, m, { failed: true })
                        : m;
                });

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

        if (text) {
            send(text);
        }
    });

    input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            $("#chat-form").requestSubmit();
        }
    });

    function autoGrow() {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 140) + "px";
    }

    input.addEventListener("input", autoGrow);

    $("#chat-retry").addEventListener("click", function () {
        const chat = current();

        const failed = chat && chat.messages.slice().reverse().find(function (m) {
            return m.role === "user" && m.failed;
        });

        if (failed) {
            send(failed.content, failed.id);
        }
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

        const ok = await UI.confirmDialog(
            "Clear all messages in this conversation?",
            {
                title: "Clear conversation",
                confirmText: "Clear"
            }
        );

        if (!ok) return;

        try {
            await saveChat(chat, {
                messages: [],
                title: DEFAULT_TITLE
            });

            showError("");
            renderHistory();
            renderMessages();
            UI.toast("Conversation cleared.");

        } catch (err) {
            UI.toast(err.message, "error");
        }
    });

    $("#history-toggle").addEventListener("click", function () {
        const open = $("#chat-history").classList.toggle("open");

        $("#history-toggle").setAttribute("aria-expanded", String(open));
    });

    // ---- Suggested questions --------------------------------------------------------------------

    SUGGESTIONS.forEach(function (text) {
        $("#suggestions").appendChild(el("button", {
            type: "button",
            class: "chip",
            text: text,
            onClick: function () {
                input.value = text;
                autoGrow();
                input.focus();
            }
        }));
    });

    loadChats();
});
