// PageSnap — 网页长截图后台服务
// 目标标签页 id 由弹窗显式传入（message.tabId）

function resolveTabId(message, sender) {
  return message.tabId ?? sender.tab?.id;
}

async function sendToContent(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ done: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(res ?? { done: true });
      }
    });
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CAPTURE_VISIBLE_TAB') {
    chrome.tabs.captureVisibleTab(null, { format: 'png' }, (dataUrl) => {
      sendResponse({ dataUrl });
    });
    return true;
  }

  if (message.type === 'SCROLL_TO') {
    const tabId = resolveTabId(message, sender);
    if (tabId == null) {
      sendResponse({ done: false, error: 'no_tab_id' });
      return false;
    }
    chrome.scripting.executeScript({
      target: { tabId },
      func: (y) => {
        window.scrollTo({ top: y, behavior: 'instant' });
        return new Promise((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => resolve(true));
          });
        });
      },
      args: [message.y],
    })
      .then(() => sendResponse({ done: true }))
      .catch((err) => sendResponse({ done: false, error: String(err) }));
    return true;
  }

  if (message.type === 'GET_PAGE_INFO') {
    const tabId = resolveTabId(message, sender);
    if (tabId == null) {
      sendResponse(null);
      return false;
    }
    chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        scrollHeight: Math.max(
          document.documentElement.scrollHeight,
          document.body.scrollHeight
        ),
        scrollWidth: Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth
        ),
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
        devicePixelRatio: window.devicePixelRatio || 1,
      }),
    })
      .then((results) => sendResponse(results[0]?.result ?? null))
      .catch(() => sendResponse(null));
    return true;
  }

  // 整页截图：唤起页面内已有的 content script
  if (message.type === 'INJECT_SELECTION_UI') {
    const tabId = resolveTabId(message, sender);
    if (tabId == null) {
      sendResponse({ done: false, error: 'no_tab_id' });
      return false;
    }
    sendToContent(tabId, { type: 'START_CAPTURE' }).then((res) =>
      sendResponse(res)
    );
    return true;
  }

  // 自定义范围截图：唤起 content script 进入圈选模式
  if (message.type === 'INJECT_CUSTOM_UI') {
    const tabId = resolveTabId(message, sender);
    if (tabId == null) {
      sendResponse({ done: false, error: 'no_tab_id' });
      return false;
    }
    sendToContent(tabId, { type: 'START_CUSTOM_SELECT' }).then((res) =>
      sendResponse(res)
    );
    return true;
  }
});