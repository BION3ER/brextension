const PANEL_ID = "brextension-panel";
const TOGGLE_ID = "brextension-toggle";
const MESSAGE_BUTTON_CLASS = "brextension-anchor-btn";

const storage = {
  async listAnchors() {
    const result = await chrome.storage.local.get({ anchors: [] });
    return result.anchors;
  },
  async saveAnchor(anchor) {
    const anchors = await storage.listAnchors();
    anchors.push(anchor);
    await chrome.storage.local.set({ anchors });
    return anchors;
  },
  async updateAnchors(anchors) {
    await chrome.storage.local.set({ anchors });
  }
};

const state = {
  activeMessageId: null,
  anchors: [],
  query: "",
  categoryFilter: "all",
  pendingSelection: ""
};

const adapters = [
  {
    name: "chatgpt",
    matches: (url) => url.includes("chat.openai.com") || url.includes("chatgpt.com"),
    findMessages: () => Array.from(document.querySelectorAll("[data-message-id]"))
  },
  {
    name: "claude",
    matches: (url) => url.includes("claude.ai"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-testid*='chat-message']"))
  },
  {
    name: "gemini",
    matches: (url) => url.includes("gemini.google.com"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-message-id], main .response-container"))
  },
  {
    name: "poe",
    matches: (url) => url.includes("poe.com"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-testid='message'], main .Message"))
  },
  {
    name: "you",
    matches: (url) => url.includes("you.com"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-testid='chat-message'], main .chat-message"))
  },
  {
    name: "perplexity",
    matches: (url) => url.includes("perplexity.ai"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-testid='message'], main .answer"))
  },
  {
    name: "deepseek",
    matches: (url) => url.includes("chat.deepseek.com"),
    findMessages: () => Array.from(document.querySelectorAll("main [data-message-id], main .message"))
  }
];

const defaultAdapter = {
  name: "generic",
  matches: () => true,
  findMessages: () => Array.from(document.querySelectorAll("main article, main [data-message-id], main .message"))
};

const getAdapter = () =>
  adapters.find((adapter) => adapter.matches(window.location.href)) || defaultAdapter;

const stableIdFromText = (text, index) => {
  const normalized = text
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${normalized || "message"}-${index}`;
};

const resolveMessageId = (message, index) => {
  return (
    message.getAttribute("data-message-id") ||
    message.getAttribute("id") ||
    stableIdFromText(message.textContent || "", index)
  );
};

const findMessageFromSelection = (selection) => {
  if (!selection?.anchorNode) return null;
  const adapter = getAdapter();
  const messages = adapter.findMessages();
  const anchorElement =
    selection.anchorNode.nodeType === Node.ELEMENT_NODE
      ? selection.anchorNode
      : selection.anchorNode.parentElement;
  if (!anchorElement) return null;
  const message = messages.find((node) => node.contains(anchorElement));
  if (!message) return null;
  const index = messages.indexOf(message);
  return { message, messageId: resolveMessageId(message, index) };
};

const findMessageElements = () => {
  const adapter = getAdapter();
  const nodes = adapter.findMessages();
  return nodes.filter((node) => !node.querySelector(`.${MESSAGE_BUTTON_CLASS}`));
};

const createAnchorButton = (messageId) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = MESSAGE_BUTTON_CLASS;
  button.textContent = "Поставить якорь";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    state.activeMessageId = messageId;
    openPanel();
    focusForm();
  });
  return button;
};

const injectAnchorButtons = () => {
  const messages = findMessageElements();
  messages.forEach((message, index) => {
    const messageId = resolveMessageId(message, index);
    if (!messageId) return;
    const button = createAnchorButton(messageId);
    message.appendChild(button);
  });
};

const ensurePanel = () => {
  if (document.getElementById(PANEL_ID)) return;
  const panel = document.createElement("section");
  panel.id = PANEL_ID;
  panel.innerHTML = `
    <header>
      <h2>Якоря</h2>
      <button type="button" class="brextension-close">×</button>
    </header>
    <form class="brextension-form">
      <label>
        Название
        <input name="title" required maxlength="80" />
      </label>
      <label>
        Категория
        <input name="category" placeholder="Например: Идея" maxlength="24" />
      </label>
      <label>
        Цвет категории
        <input name="color" type="color" value="#7c3aed" />
      </label>
      <label>
        Заметка
        <textarea name="note" maxlength="240" rows="3"></textarea>
      </label>
      <button type="submit">Сохранить якорь</button>
    </form>
    <div class="brextension-list">
      <div class="brextension-filters">
        <label>
          Поиск
          <input name="search" placeholder="Название якоря" />
        </label>
        <label>
          Категория
          <select name="category">
            <option value="all">Все</option>
          </select>
        </label>
      </div>
      <h3>Список якорей</h3>
      <div class="brextension-anchors"></div>
    </div>
  `;
  document.body.appendChild(panel);

  const closeButton = panel.querySelector(".brextension-close");
  closeButton.addEventListener("click", closePanel);

  const form = panel.querySelector(".brextension-form");
  form.addEventListener("submit", handleSubmit);

  const searchInput = panel.querySelector("input[name='search']");
  searchInput.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    renderAnchors();
  });

  const categorySelect = panel.querySelector("select[name='category']");
  categorySelect.addEventListener("change", (event) => {
    state.categoryFilter = event.target.value;
    renderAnchors();
  });
};

const populateForm = ({ title = "", note = "" }) => {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const titleInput = panel.querySelector("input[name='title']");
  const noteInput = panel.querySelector("textarea[name='note']");
  if (titleInput && title) titleInput.value = title;
  if (noteInput && note) noteInput.value = note;
};

const ensureToggle = () => {
  if (document.getElementById(TOGGLE_ID)) return;
  const toggle = document.createElement("button");
  toggle.id = TOGGLE_ID;
  toggle.type = "button";
  toggle.textContent = "Якоря";
  toggle.addEventListener("click", () => {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return;
    panel.classList.toggle("open");
  });
  document.body.appendChild(toggle);
};

const openPanel = () => {
  ensurePanel();
  const panel = document.getElementById(PANEL_ID);
  panel.classList.add("open");
};

const closePanel = () => {
  const panel = document.getElementById(PANEL_ID);
  if (panel) panel.classList.remove("open");
};

const focusForm = () => {
  const panel = document.getElementById(PANEL_ID);
  const input = panel?.querySelector("input[name='title']");
  input?.focus();
};

const handleSubmit = async (event) => {
  event.preventDefault();
  if (!state.activeMessageId) return;
  const form = event.currentTarget;
  const formData = new FormData(form);
  const title = String(formData.get("title") || "").trim();
  if (!title) return;
  const anchor = {
    anchorId: crypto.randomUUID(),
    messageId: state.activeMessageId,
    title,
    category: String(formData.get("category") || "").trim(),
    color: String(formData.get("color") || "#7c3aed"),
    note: String(formData.get("note") || "").trim(),
    selectionText: state.pendingSelection || "",
    createdAt: new Date().toISOString()
  };
  state.anchors = await storage.saveAnchor(anchor);
  renderAnchors();
  form.reset();
  form.querySelector("input[name='color']").value = anchor.color;
  state.pendingSelection = "";
};

const findSelectionMatch = (root, selectionText) => {
  if (!selectionText) return null;
  const normalized = selectionText.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    const nodeText = node.textContent?.replace(/\s+/g, " ").trim() || "";
    if (nodeText.includes(normalized)) {
      return node.parentElement || null;
    }
  }
  return null;
};

const handleJump = (messageId) => {
  const safeId = CSS.escape(messageId);
  const target =
    document.querySelector(`[data-message-id="${safeId}"]`) ||
    document.getElementById(messageId);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("brextension-highlight");
    setTimeout(() => target.classList.remove("brextension-highlight"), 1200);
  }
};

const handleDelete = async (anchorId) => {
  state.anchors = state.anchors.filter((anchor) => anchor.anchorId !== anchorId);
  await storage.updateAnchors(state.anchors);
  renderAnchors();
};

const renderAnchors = () => {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const container = panel.querySelector(".brextension-anchors");
  if (!container) return;
  const categorySelect = panel.querySelector("select[name='category']");
  container.innerHTML = "";
  if (!state.anchors.length) {
    container.innerHTML = `<p class="brextension-empty">Пока нет якорей.</p>`;
    if (categorySelect) categorySelect.innerHTML = `<option value="all">Все</option>`;
    return;
  }
  const categories = Array.from(
    new Set(state.anchors.map((anchor) => anchor.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  if (categorySelect) {
    const options = ['<option value="all">Все</option>']
      .concat(categories.map((category) => `<option value="${category}">${category}</option>`))
      .join("");
    categorySelect.innerHTML = options;
    categorySelect.value = state.categoryFilter;
  }

  const filteredAnchors = state.anchors.filter((anchor) => {
    const matchesQuery = !state.query || anchor.title.toLowerCase().includes(state.query);
    const matchesCategory =
      state.categoryFilter === "all" || anchor.category === state.categoryFilter;
    return matchesQuery && matchesCategory;
  });

  if (!filteredAnchors.length) {
    container.innerHTML = `<p class="brextension-empty">Ничего не найдено.</p>`;
    return;
  }

  filteredAnchors.forEach((anchor) => {
    const item = document.createElement("div");
    item.className = "brextension-anchor";
    item.innerHTML = `
      <div class="brextension-anchor-title">${anchor.title}</div>
      <div class="brextension-anchor-meta">
        <span class="brextension-chip" style="--chip:${anchor.color}">${anchor.category || "Без категории"}</span>
        <button type="button" class="brextension-jump">Перейти</button>
        <button type="button" class="brextension-delete">Удалить</button>
      </div>
      ${anchor.note ? `<p class="brextension-note">${anchor.note}</p>` : ""}
    `;
    item.querySelector(".brextension-jump").addEventListener("click", () => {
      handleJump(anchor.messageId);
      const target =
        document.querySelector(`[data-message-id="${CSS.escape(anchor.messageId)}"]`) ||
        document.getElementById(anchor.messageId);
      const match = target ? findSelectionMatch(target, anchor.selectionText) : null;
      if (match) {
        match.scrollIntoView({ behavior: "smooth", block: "center" });
        match.classList.add("brextension-highlight");
        setTimeout(() => match.classList.remove("brextension-highlight"), 1200);
      }
    });
    item.querySelector(".brextension-delete").addEventListener("click", () => handleDelete(anchor.anchorId));
    container.appendChild(item);
  });
};

const init = async () => {
  ensurePanel();
  ensureToggle();
  state.anchors = await storage.listAnchors();
  renderAnchors();
  injectAnchorButtons();
  const observer = new MutationObserver(() => injectAnchorButtons());
  observer.observe(document.body, { childList: true, subtree: true });
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "BREXTENSION_ADD_ANCHOR") return;
  const selection = String(message.selectionText || "").trim();
  if (!selection) return;
  const selectionInfo = findMessageFromSelection(window.getSelection());
  if (selectionInfo?.messageId) {
    state.activeMessageId = selectionInfo.messageId;
  }
  state.pendingSelection = selection;
  const autoTitle = selection.length > 60 ? `${selection.slice(0, 57)}...` : selection;
  const autoAnchor = {
    anchorId: crypto.randomUUID(),
    messageId: state.activeMessageId || stableIdFromText(selection, Date.now()),
    title: autoTitle,
    category: "",
    color: "#7c3aed",
    note: selection,
    selectionText: selection,
    createdAt: new Date().toISOString()
  };
  storage.saveAnchor(autoAnchor).then((anchors) => {
    state.anchors = anchors;
    renderAnchors();
  });
  openPanel();
  populateForm({ title: autoTitle, note: selection });
  focusForm();
});
