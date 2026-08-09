// PageSnap — 网页长截图内容脚本
// 支持：整页截图 / 自定义范围截图（两点标记：滚动页面后设起点/终点）
// 截图过程中不显示浮层；隐藏吸顶/固定元素；相邻两屏重叠裁剪消除接缝

let overlay = null;
const STITCH_OVERLAP = 80; // 相邻两屏重叠像素，用于消除拼接接缝产生的重复横线
let hiddenStickyEls = []; // 截图期间被隐藏的吸顶/固定元素，截完恢复

// 自定义截图的滚动范围（像素，基于页面 scrollTop）
let captureRange = null; // { start, end }，null 表示整页
let selectionStart = null; // 两点标记式的起点 scrollTop
let captureDpr = 1; // 截图时的设备像素比，用于把逻辑像素换算成物理像素

// ---------- 滚动条隐藏 ----------
function setupScrollbarHide() {
  const style = document.createElement('style');
  style.id = '__pagesnap_scrollbar_hide';
  style.textContent = `
    html.__ps-capturing::-webkit-scrollbar,
    html.__ps-capturing *::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
    html.__ps-capturing, html.__ps-capturing body { scrollbar-width: none !important; }
  `;
  document.head.appendChild(style);
}

function removeScrollbarHide() {
  const style = document.getElementById('__pagesnap_scrollbar_hide');
  if (style) style.remove();
}

// ---------- 预览/选区 UI ----------
function createOverlay() {
  if (overlay) return;

  overlay = document.createElement('div');
  overlay.id = '__pagesnap_overlay';
  overlay.innerHTML = `
    <div id="__pagesnap_preview" style="display:none">
      <div id="__pagesnap_preview_header">
        <span>长图预览</span>
        <div>
          <button id="__pagesnap_download_btn" class="__ps-btn __ps-btn-primary">下载长图</button>
          <button id="__pagesnap_retake_btn" class="__ps-btn __ps-btn-secondary">重新截图</button>
          <button id="__pagesnap_close_preview_btn" class="__ps-btn __ps-btn-ghost">✕</button>
        </div>
      </div>
      <div id="__pagesnap_preview_content"></div>
    </div>
    <div id="__pagesnap_select" style="display:none">
      <div id="__pagesnap_sel_startline" style="display:none"></div>
      <div id="__pagesnap_sel_endline" style="display:none"></div>
      <div id="__pagesnap_sel_toolbar">
        <span id="__pagesnap_sel_hint">滚动页面到起始位置，点击「设起点」；再滚到结束位置，点击「设终点并截图」</span>
        <button id="__pagesnap_sel_start" class="__ps-btn __ps-btn-primary">设起点</button>
        <button id="__pagesnap_sel_finish" class="__ps-btn __ps-btn-secondary">设终点并截图</button>
        <button id="__pagesnap_sel_cancel" class="__ps-btn __ps-btn-ghost">✕</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const style = document.createElement('style');
  style.id = '__pagesnap_style';
  style.textContent = `
    #__pagesnap_overlay {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      pointer-events: none;
    }
    #__pagesnap_preview {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0,0,0,0.7);
      z-index: 5;
      display: none;
      flex-direction: column;
      pointer-events: auto;
    }
    #__pagesnap_preview_header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 24px;
      background: #1a1a2e;
      color: #fff;
    }
    #__pagesnap_preview_header > span {
      font-size: 16px;
      font-weight: 600;
    }
    #__pagesnap_preview_header > div {
      display: flex;
      gap: 8px;
    }
    #__pagesnap_preview_content {
      flex: 1;
      overflow: auto;
      display: flex;
      justify-content: center;
      padding: 24px;
    }
    #__pagesnap_preview_content img {
      max-width: 100%;
      box-shadow: 0 4px 24px rgba(0,0,0,0.2);
      border-radius: 4px;
    }
    #__pagesnap_sel_startline, #__pagesnap_sel_endline {
      position: fixed;
      left: 0; right: 0;
      height: 3px;
      z-index: 3;
      pointer-events: none;
    }
    #__pagesnap_sel_startline {
      border-top: 2px dashed rgba(74,144,217,0.9);
    }
    #__pagesnap_sel_endline {
      border-bottom: 2px dashed rgba(240,140,60,0.95);
    }
    #__pagesnap_sel_toolbar {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: #1a1a2e;
      color: #fff;
      padding: 12px 20px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      gap: 10px;
      z-index: 4;
      box-shadow: 0 8px 32px rgba(0,0,0,0.35);
      pointer-events: auto;
      max-width: 92vw;
      flex-wrap: wrap;
      justify-content: center;
    }
    #__pagesnap_sel_hint { font-size: 12px; color: rgba(255,255,255,0.7); }
    .__ps-btn {
      border: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s;
    }
    .__ps-btn-primary { background: #4A90D9; color: #fff; }
    .__ps-btn-primary:hover { background: #357ABD; }
    .__ps-btn-secondary { background: rgba(255,255,255,0.1); color: #fff; }
    .__ps-btn-secondary:hover { background: rgba(255,255,255,0.2); }
    .__ps-btn-ghost {
      background: transparent;
      color: rgba(255,255,255,0.7);
      font-size: 16px;
      padding: 8px 12px;
    }
    .__ps-btn-ghost:hover { color: #fff; }
  `;
  document.head.appendChild(style);

  document.querySelector('#__pagesnap_download_btn').addEventListener('click', () => {
    const img = document.querySelector('#__pagesnap_preview_content img');
    if (!img) return;
    const a = document.createElement('a');
    a.href = img.src;
    a.download = `pagesnap_${Date.now()}.png`;
    a.click();
  });
  document.querySelector('#__pagesnap_retake_btn').addEventListener('click', () => {
    const preview = document.querySelector('#__pagesnap_preview');
    if (preview) preview.style.display = 'none';
    startCapture();
  });
  document.querySelector('#__pagesnap_close_preview_btn').addEventListener('click', destroyOverlay);
  document.querySelector('#__pagesnap_sel_start').addEventListener('click', () => {
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    selectionStart = scrollY;
    const line = document.querySelector('#__pagesnap_sel_startline');
    line.style.top = '0px';
    line.style.display = 'block';
    const hint = document.querySelector('#__pagesnap_sel_hint');
    hint.textContent = '起点已设置，现在滚动到结束位置，点击「设终点并截图」';
  });
  document.querySelector('#__pagesnap_sel_finish').addEventListener('click', () => {
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    if (selectionStart == null) {
      alert('请先滚动到起始位置并点击「设起点」');
      return;
    }
    // 终点 = 设终点时视口底部（你看到的最下方）
    const end = scrollY + window.innerHeight;
    captureRange = {
      start: Math.min(selectionStart, end),
      end: Math.max(selectionStart, end),
    };
    if (captureRange.end - captureRange.start < window.innerHeight) {
      captureRange.end = captureRange.start + window.innerHeight;
    }

    const sel = document.querySelector('#__pagesnap_select');
    sel.style.display = 'none';
    startCapture();
  });
  document.querySelector('#__pagesnap_sel_cancel').addEventListener('click', () => {
    closeSelection();
    captureRange = null;
  });
}

function destroyOverlay() {
  closeSelection();
  if (overlay) {
    overlay.remove();
    overlay = null;
  }
  const style = document.getElementById('__pagesnap_style');
  if (style) style.remove();
  removeScrollbarHide();
  restoreStickyElements();
  restoreTitle();
  captureRange = null;
}

// ---------- 标题进度 ----------
let originalTitle = '';
function saveTitle() {
  if (!originalTitle) originalTitle = document.title;
}
function updateTitle(text) {
  saveTitle();
  document.title = text;
}
function restoreTitle() {
  if (originalTitle) {
    document.title = originalTitle;
    originalTitle = '';
  }
}

// ---------- 隐藏吸顶/固定元素 ----------
function hideStickyElements() {
  const candidates = [];
  const all = document.querySelectorAll('body *');
  all.forEach((el) => {
    if (
      el.closest('#__pagesnap_overlay') ||
      el.getAttribute('id') === '__pagesnap_overlay'
    ) {
      return;
    }
    // 已隐藏的跳过
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return;

    const rect = el.getBoundingClientRect();
    if (rect.height < 2 || rect.width < 2) return;

    const pos = style.position;
    const zIndex = parseInt(style.zIndex, 10) || 0;
    const posFloating = pos === 'fixed' || pos === 'sticky';
    const highZ = zIndex >= 900; // 覆盖页面的悬浮层（顶部导航/弹层）
    const topOverlay = rect.top < 80 && rect.height < window.innerHeight * 0.5;

    if (posFloating || (highZ && topOverlay)) {
      candidates.push(el);
    }
  });

  // 隐藏新发现的悬浮元素（不重复记录已隐藏的）
  const newly = candidates.filter(
    (el) => !el.dataset.pagesnapHidden
  );
  newly.forEach((el) => {
    el.dataset.pagesnapHidden = '1';
    el.dataset.pagesnapOldDisplay = el.style.display || '';
    el.style.display = 'none';
  });
}

function restoreStickyElements() {
  document
    .querySelectorAll('[data-pagesnap-hidden="1"]')
    .forEach((el) => {
      el.style.display = el.dataset.pagesnapOldDisplay || '';
      delete el.dataset.pagesnapHidden;
      delete el.dataset.pagesnapOldDisplay;
    });
  hiddenStickyEls = [];
}

// ---------- 选区交互（两点标记式：滚动页面 + 设起点/设终点） ----------
function openSelection() {
  createOverlay();
  const sel = document.querySelector('#__pagesnap_select');
  sel.style.display = 'block';

  const hint = document.querySelector('#__pagesnap_sel_hint');
  hint.textContent = '先滚动页面到截图的起始位置，点击「设起点」，再滚动到结束位置，点击「设终点并截图」';

  const startLine = document.querySelector('#__pagesnap_sel_startline');
  startLine.style.display = 'none';

  const endLine = document.querySelector('#__pagesnap_sel_endline');
  endLine.style.display = 'block';
  endLine.style.top = 'auto';
  endLine.style.bottom = '-1px';

  window.addEventListener('scroll', onSelectScroll, { passive: true });
}

function onSelectScroll() {
  const endLine = document.querySelector('#__pagesnap_sel_endline');
  if (!endLine) return;
  endLine.style.display = 'block';
  endLine.style.top = 'auto';
  endLine.style.bottom = '-1px';
}

function closeSelection() {
  window.removeEventListener('scroll', onSelectScroll);
  const sel = document.querySelector('#__pagesnap_select');
  if (sel) sel.style.display = 'none';
  selectionStart = null;
}

// ---------- 主流程 ----------
function startCapture() {
  updateTitle('PageSnap 正在截取 0%');

  // 先隐藏吸顶/固定元素
  hideStickyElements();

  // 准备阶段：滚到起始位置并隐藏滚动条
  const startY = captureRange ? captureRange.start : 0;
  chrome.runtime.sendMessage({ type: 'SCROLL_TO', y: startY }).then(() => {
    setupScrollbarHide();
    setTimeout(runCapture, 300);
  });
}

async function runCapture() {
  const pageInfo = await chrome.runtime.sendMessage({ type: 'GET_PAGE_INFO' });
  if (!pageInfo) {
    alert('获取页面信息失败');
    restoreStickyElements();
    destroyOverlay();
    return;
  }

  const viewportHeight = pageInfo.innerHeight;
  captureDpr = pageInfo.devicePixelRatio || 1;
  // 自定义模式：完全使用用户记录的位移，不再依赖（可能因懒加载变化的）scrollHeight
  const start = captureRange ? Math.max(0, captureRange.start) : 0;
  const end = captureRange
    ? Math.max(start + 1, captureRange.end)
    : Math.max(pageInfo.scrollHeight, start + 1);

  const step = Math.max(10, viewportHeight - STITCH_OVERLAP);
  const steps = Math.max(1, Math.ceil((end - start) / step));
  const captures = [];

  for (let i = 0; i < steps; i++) {
    // 每屏截图前都隐藏一次：动态悬浮元素（如底部点赞胶囊）会在滚动后被 JS 显示出来
    hideStickyElements();

    const y = start + i * step;
    await chrome.runtime.sendMessage({ type: 'SCROLL_TO', y });
    await new Promise((r) => setTimeout(r, 220));

    const result = await chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE_TAB' });
    if (result?.dataUrl) {
      captures.push({ dataUrl: result.dataUrl, y, height: viewportHeight });
    }

    const pct = Math.min(98, Math.round(((i + 1) / steps) * 100));
    updateTitle(`PageSnap 正在截取 ${pct}%`);
  }

  // 回到顶部并恢复滚动条
  await chrome.runtime.sendMessage({ type: 'SCROLL_TO', y: 0 });
  removeScrollbarHide();
  restoreStickyElements();
  updateTitle('PageSnap 正在拼接长图…');

  try {
    const stitchedDataUrl = await stitchCaptures(captures);
    showPreview(stitchedDataUrl);
  } catch (err) {
    alert('拼接图片失败: ' + err.message);
  }

  restoreTitle();
}

function stitchCaptures(captures) {
  return new Promise((resolve, reject) => {
    if (captures.length === 0) {
      reject(new Error('没有截图数据'));
      return;
    }

    const imgs = [];
    let loaded = 0;

    captures.forEach((cap, i) => {
      const img = new Image();
      img.onload = () => {
        loaded++;
        imgs[i] = img;
        if (loaded === captures.length) {
          doStitch();
        }
      };
      img.onerror = () => reject(new Error(`截图 ${i + 1} 加载失败`));
      img.src = cap.dataUrl;
    });

    // 在重叠带内做水平偏移匹配，返回两帧间最佳水平偏移 dx（下一帧相对上一帧）
    function findBestOffset(topCanvas, bottomCanvas, overlapPx) {
      const maxOffset = 12; // 允许的水平偏移范围（物理像素）
      const bandH = Math.max(10, Math.floor(overlapPx * 0.5)); // 比对用的带状高度
      const ctxTop = topCanvas.getContext('2d');
      const ctxBottom = bottomCanvas.getContext('2d');
      const w = topCanvas.width;
      const hImg = topCanvas.height;

      // 上一帧的重叠带：取底部 bandH 行
      const topData = ctxTop.getImageData(0, hImg - bandH, w, bandH).data;
      // 下一帧的对应带：取顶部 bandH 行
      const bottomData = ctxBottom.getImageData(0, 0, w, bandH).data;

      let bestDx = 0;
      let bestScore = Infinity;

      for (let dx = -maxOffset; dx <= maxOffset; dx++) {
        let score = 0;
        const sampleW = 32; // 间隔采样，提升性能
        for (let row = 0; row < bandH; row += 2) {
          const tyTop = row * w * 4;
          const tyBtm = row * w * 4;
          for (let px = 0; px < w; px += sampleW) {
            const sx = px + dx;
            if (sx < 0 || sx >= w) continue;
            const iT = tyTop + px * 4;
            const iB = tyBtm + sx * 4;
            const dr = topData[iT] - bottomData[iB];
            const dg = topData[iT + 1] - bottomData[iB + 1];
            const db = topData[iT + 2] - bottomData[iB + 2];
            score += dr * dr + dg * dg + db * db;
          }
        }
        if (score < bestScore) {
          bestScore = score;
          bestDx = dx;
        }
      }
      return bestDx;
    }

   function doStitch() {
      const width = imgs[0].naturalWidth;
      // 物理像素重叠量：滚动步长是逻辑像素，截图是物理像素（×DPR），
      // 必须把重叠量换算成物理像素，否则拼接时重叠区重复贴两次 → 句子重复出现
      const overlapPx = Math.round(STITCH_OVERLAP * captureDpr);
      // 预先生成每帧画布，便于像素访问
      const canvases = imgs.map((img) => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        return c;
      });

      const totalHeight = canvases.reduce(
        (sum, c, i) => sum + (i === 0 ? c.height : c.height - overlapPx),
        0
      );

      // 自定义范围：物理像素高度换算
      const clipTo = captureRange
        ? Math.min(
            totalHeight,
            Math.max(1, Math.round((captureRange.end - captureRange.start) * captureDpr))
          )
        : totalHeight;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = clipTo;
      const ctx = canvas.getContext('2d');

      let y = 0;

      canvases.forEach((c, i) => {
        let drawH = i === 0 ? c.height : c.height - overlapPx;
        let srcY = i === 0 ? 0 : overlapPx;
        let dx = 0;

        // 除第一帧外，先求最佳水平对齐偏移
        if (i > 0) {
          dx = findBestOffset(canvases[i - 1], c, overlapPx);
        }

        // 最后一帧取整剩余
        const remain = clipTo - y;
        const useH = Math.min(drawH, Math.max(0, remain));
        if (useH > 0) {
          // 水平偏移 dx：从源裁掉越界侧 |dx| px，平移后贴到主画布，保持宽度一致
          const safe = width - Math.abs(dx);
          const destX = dx < 0 ? 0 : dx;
          const srcX = dx < 0 ? -dx : 0;
          ctx.drawImage(c, srcX, srcY, safe, useH, destX, y, safe, useH);
        }
        y += drawH;
      });

      resolve(canvas.toDataURL('image/png'));
    }
  });
}

function showPreview(dataUrl) {
  const preview = document.querySelector('#__pagesnap_preview');
  const content = document.querySelector('#__pagesnap_preview_content');
  content.innerHTML = `<img src="${dataUrl}" alt="长截图预览" />`;
  preview.style.display = 'flex';
}

// 监听弹窗消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_CAPTURE') {
    captureRange = null; // 整页
    createOverlay();
    startCapture();
    sendResponse({ started: true });
  }
  if (message.type === 'START_CUSTOM_SELECT') {
    captureRange = null;
    openSelection();
    sendResponse({ started: true });
  }
  return true;
});