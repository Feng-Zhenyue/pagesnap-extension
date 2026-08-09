const statusText = document.getElementById('statusText');
const statusBox = document.getElementById('status');
const captureBtn = document.getElementById('captureBtn');
const customBtn = document.getElementById('customBtn');

// 检测当前标签页是否可截图
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    setStatus('无法获取当前页面', true);
    captureBtn.disabled = true;
    customBtn.disabled = true;
    return;
  }

  if (!/^https?:/.test(tab.url || '')) {
    setStatus('当前为浏览器内置页面，无法截图', true);
    captureBtn.disabled = true;
    customBtn.disabled = true;
    return;
  }

  setStatus('检测到可截图的网页', false);
}

function setStatus(text, warning) {
  statusText.textContent = text;
  statusBox.classList.toggle('warning', warning);
}

async function sendToPage(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  await chrome.runtime.sendMessage({ type, tabId: tab.id });
  window.close();
}

captureBtn.addEventListener('click', () => sendToPage('INJECT_SELECTION_UI'));
customBtn.addEventListener('click', () => sendToPage('INJECT_CUSTOM_UI'));

init();