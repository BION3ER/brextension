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
  categoryFilter: "all"
};

const findMessageElements = () => {
  const nodes = document.querySelectorAll("[data-message-id]");
  return Array.from(nodes).filter((node) => !node.querySelector(`.${MESSAGE_BUTTON_CLASS}`));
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
  messages.forEach((message) => {
    const messageId = message.getAttribute("data-message-id");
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
    createdAt: new Date().toISOString()
  };
  state.anchors = await storage.saveAnchor(anchor);
  renderAnchors();
  form.reset();
  form.querySelector("input[name='color']").value = anchor.color;
};

const handleJump = (messageId) => {
  const target = document.querySelector(`[data-message-id="${messageId}"]`);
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
    item.querySelector(".brextension-jump").addEventListener("click", () => handleJump(anchor.messageId));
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
