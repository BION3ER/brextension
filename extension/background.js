const CONTEXT_MENU_ID = "brextension-add-anchor";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: "Добавить якорь",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab?.id) return;
  chrome.tabs.sendMessage(tab.id, {
    type: "BREXTENSION_ADD_ANCHOR",
    selectionText: info.selectionText || ""
  });
});
