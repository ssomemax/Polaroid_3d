import { composePolaroid, loadNormalizedImage } from './composer.js';
import { exportInteractiveHtml } from './exporter.js';
import { BACK_STYLES, DEFAULT_STATE, FILTERS, FORMATS, FORMAT_ORDER, FRAMES, INKS } from './formats.js';
import { SAMPLE_PHOTO_URL } from './generated/export-assets.js';
import { createStage } from './stage.js';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children) {
    if (child != null) node.append(child);
  }
  return node;
}

async function bootStudio() {
  const root = document.getElementById('app');
  if (!root) return;

  const state = { ...DEFAULT_STATE };
  let activeImg = null;
  let stage = null;
  let activeTab = 'paper';
  let refreshTimer = 0;

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*',
    class: 'sr-only',
    id: 'photo-upload-input',
  });
  root.append(fileInput);

  // Header
  const uploadBtn = el('button', { type: 'button', class: 'btn btn-soft', id: 'btn-upload' }, '上传照片');
  const exportBtn = el('button', { type: 'button', class: 'btn btn-primary', id: 'btn-export' }, '导出 HTML');
  const header = el(
    'header',
    { class: 'topbar' },
    el(
      'div',
      { class: 'brand' },
      el('span', { class: 'brand-dot', 'aria-hidden': 'true' }),
      el('strong', {}, 'Polaroid 3D'),
      el('span', { class: 'brand-tag' }, 'Instant Film Studio')
    ),
    el('div', { class: 'topbar-actions' }, uploadBtn, exportBtn)
  );

  // 3D Stage area
  const canvas = el('canvas', { class: 'stage-canvas', 'aria-label': '3D 拍立得交互预览舞台' });
  const devBadge = el('div', { class: 'stage-badge', hidden: true }, '显影中…');
  const ICON_FLIP =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/></svg>';
  const ICON_DEVELOP =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="10" height="9.5" rx="0.8"/><path d="M12 8.2l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/></svg>';
  const ICON_GYRO =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="4.5" width="7" height="15" rx="1.6" transform="rotate(-14 12 12)"/><path d="M5 9.5a8.5 8.5 0 0 0 0 5"/><path d="M19 9.5a8.5 8.5 0 0 1 0 5"/></svg>';

  const flipPill = el('button', { type: 'button', class: 'pill-btn', id: 'btn-flip', 'aria-pressed': 'false', 'aria-label': '翻面查看', title: '翻面查看' });
  flipPill.innerHTML = ICON_FLIP;
  const devPill = el('button', { type: 'button', class: 'pill-btn', id: 'btn-develop', 'aria-label': '重播显影', title: '重播显影' });
  devPill.innerHTML = ICON_DEVELOP;
  const gyroPill = el('button', { type: 'button', class: 'pill-btn', id: 'btn-gyro', hidden: true, 'aria-label': '体感光影', title: '体感光影' });
  gyroPill.innerHTML = ICON_GYRO;
  const toastEl = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });
  const dropHint = el('div', { class: 'drop-overlay', hidden: true }, '松开即可更换拍立得照片');
  const stageLoading = el('p', { class: 'stage-loading' }, '正在准备暗房显影…');

  const stageArea = el(
    'section',
    { class: 'stage-area' },
    canvas,
    stageLoading,
    devBadge,
    el('div', { class: 'stage-pills' }, flipPill, devPill, gyroPill),
    toastEl,
    dropHint
  );

  // Panel controls
  const tabButtons = {};
  const tabPanels = {};
  const tabDefs = [
    { id: 'paper', label: '相纸' },
    { id: 'photo', label: '画面' },
    { id: 'text', label: '文字' },
  ];
  const tabBar = el(
    'div',
    { class: 'tabs', role: 'tablist' },
    ...tabDefs.map((t) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'tab-btn',
          role: 'tab',
          'data-tab': t.id,
          'aria-selected': t.id === activeTab ? 'true' : 'false',
          onClick: () => switchTab(t.id),
        },
        t.label
      );
      tabButtons[t.id] = b;
      return b;
    })
  );

  // --- Tab 1: Paper & Format ---
  const formatCards = {};
  const formatGrid = el(
    'div',
    { class: 'format-grid' },
    ...FORMAT_ORDER.map((fid) => {
      const f = FORMATS[fid];
      const previewAspect = `${f.paperMm[0]} / ${f.paperMm[1]}`;
      const card = el(
        'button',
        {
          type: 'button',
          class: 'format-card',
          'data-format': fid,
          onClick: () => {
            state.format = fid;
            syncControlUI();
            renderCard(true);
          },
        },
        el('span', { class: 'format-mini', style: { aspectRatio: previewAspect } }),
        el('span', { class: 'format-title' }, f.label),
        el('span', { class: 'format-meta' }, `${f.sizeText} · 画面 ${f.windowText}`)
      );
      formatCards[fid] = card;
      return card;
    })
  );

  const frameSwatches = {};
  const frameRow = el(
    'div',
    { class: 'swatch-row' },
    ...Object.values(FRAMES).map((fr) => {
      const sw = el(
        'button',
        {
          type: 'button',
          class: 'swatch',
          'data-frame': fr.id,
          title: fr.label,
          'aria-label': fr.label,
          onClick: () => {
            state.frame = fr.id;
            syncControlUI();
            renderCard(false);
          },
        },
        el('span', {
          class: 'swatch-dot',
          style: { backgroundColor: `rgb(${fr.rgb.join(',')})` },
        }),
        el('span', { class: 'swatch-label' }, fr.label)
      );
      frameSwatches[fr.id] = sw;
      return sw;
    })
  );

  const backPills = {};
  const backRow = el(
    'div',
    { class: 'pill-row' },
    ...Object.values(BACK_STYLES).map((bs) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'chip-btn',
          'data-back': bs.id,
          onClick: () => {
            state.backStyle = bs.id;
            syncControlUI();
            renderCard(false);
            stage?.setSide('back');
          },
        },
        bs.label
      );
      backPills[bs.id] = b;
      return b;
    })
  );

  tabPanels.paper = el(
    'div',
    { class: 'tab-panel', 'data-panel': 'paper' },
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '标准相纸尺寸'), formatGrid),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '相纸边框配色'), frameRow),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '背面相纸样式'), backRow)
  );

  // --- Tab 2: Photo & Film Filter ---
  const replacePhotoBtn = el('button', { type: 'button', class: 'btn btn-soft full', onClick: () => fileInput.click() }, '选择 / 更换照片（支持手机相册）');
  const zoomInput = el('input', { type: 'range', min: '1', max: '2.5', step: '0.02', value: String(state.zoom), id: 'zoom-range' });
  const cropXInput = el('input', { type: 'range', min: '-1', max: '1', step: '0.02', value: String(state.cropX), id: 'cropx-range' });
  const cropYInput = el('input', { type: 'range', min: '-1', max: '1', step: '0.02', value: String(state.cropY), id: 'cropy-range' });
  const zoomValue = el('span', { class: 'range-val' }, `${state.zoom.toFixed(2)}×`);
  const resetCropBtn = el(
    'button',
    {
      type: 'button',
      class: 'link-btn',
      onClick: () => {
        state.zoom = 1;
        state.cropX = 0;
        state.cropY = 0;
        syncControlUI();
        renderCard(false);
      },
    },
    '重置构图'
  );

  const filterPills = {};
  const filterRow = el(
    'div',
    { class: 'pill-row' },
    ...Object.values(FILTERS).map((fl) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'chip-btn',
          'data-filter': fl.id,
          onClick: () => {
            state.filter = fl.id;
            syncControlUI();
            renderCard(false);
            stage?.setSide('front');
          },
        },
        fl.label
      );
      filterPills[fl.id] = b;
      return b;
    })
  );

  const dateToggle = el('input', { type: 'checkbox', id: 'date-toggle', checked: state.showDate });
  const dateInput = el('input', { type: 'text', class: 'text-input', id: 'date-input', value: state.dateStamp, maxlength: '16', placeholder: "'26 12 08" });

  tabPanels.photo = el(
    'div',
    { class: 'tab-panel', 'data-panel': 'photo', hidden: true },
    el('div', { class: 'field' }, replacePhotoBtn),
    el(
      'div',
      { class: 'field' },
      el('div', { class: 'field-head' }, el('span', { class: 'field-label' }, '胶片质感滤镜')),
      filterRow
    ),
    el(
      'div',
      { class: 'field' },
      el('div', { class: 'field-head' }, el('span', { class: 'field-label' }, '画面缩放与平移'), el('div', { class: 'field-head-right' }, zoomValue, resetCropBtn)),
      el('label', { class: 'slider-row' }, el('span', {}, '缩放'), zoomInput),
      el('label', { class: 'slider-row' }, el('span', {}, '左右'), cropXInput),
      el('label', { class: 'slider-row' }, el('span', {}, '上下'), cropYInput)
    ),
    el(
      'div',
      { class: 'field' },
      el('label', { class: 'check-row' }, dateToggle, el('span', {}, '角落石英日期印记')),
      dateInput
    )
  );

  // --- Tab 3: Text & Foil Ink ---
  const captionInput = el('input', {
    type: 'text',
    class: 'text-input',
    id: 'caption-input',
    value: state.caption,
    maxlength: '48',
    placeholder: '写在正面留白处的一句话…',
  });
  const inkPills = {};
  const inkRow = el(
    'div',
    { class: 'pill-row' },
    ...Object.values(INKS).map((ik) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'chip-btn',
          'data-ink': ik.id,
          onClick: () => {
            state.ink = ik.id;
            syncControlUI();
            renderCard(false);
          },
        },
        ik.label
      );
      inkPills[ik.id] = b;
      return b;
    })
  );

  const backNoteInput = el('textarea', {
    class: 'text-area',
    id: 'back-note-input',
    rows: '4',
    maxlength: '180',
    placeholder: '翻到背面留给朋友的话…',
  });
  backNoteInput.value = state.backNote;

  const backMetaInput = el('input', {
    type: 'text',
    class: 'text-input',
    id: 'back-meta-input',
    value: state.backMeta,
    maxlength: '36',
    placeholder: '地点 / 纪念编号（如 TOKYO · 2026）',
  });

  tabPanels.text = el(
    'div',
    { class: 'tab-panel', 'data-panel': 'text', hidden: true },
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '正面下巴题字'), captionInput),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '字迹材质（支持 3D 金属/全息反光）'), inkRow),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '背面手写留言（点击输入框自动翻面预览）'), backNoteInput),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, '背面地点 / 落款小字'), backMetaInput)
  );

  const panelBody = el('div', { class: 'panel-body' }, tabPanels.paper, tabPanels.photo, tabPanels.text);
  const controlPanel = el('aside', { class: 'controls' }, tabBar, panelBody);

  const workspace = el('main', { class: 'workspace' }, stageArea, controlPanel);
  root.append(header, workspace);

  let toastTimer = 0;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3200);
  }

  function switchTab(nextTab) {
    activeTab = nextTab;
    for (const [id, btn] of Object.entries(tabButtons)) {
      const active = id === nextTab;
      btn.setAttribute('aria-selected', String(active));
      btn.toggleAttribute('data-active', active);
    }
    for (const [id, panel] of Object.entries(tabPanels)) {
      panel.hidden = id !== nextTab;
    }
  }

  function syncControlUI() {
    for (const [id, c] of Object.entries(formatCards)) c.toggleAttribute('data-active', id === state.format);
    for (const [id, s] of Object.entries(frameSwatches)) s.toggleAttribute('data-active', id === state.frame);
    for (const [id, b] of Object.entries(backPills)) b.toggleAttribute('data-active', id === state.backStyle);
    for (const [id, b] of Object.entries(filterPills)) b.toggleAttribute('data-active', id === state.filter);
    for (const [id, b] of Object.entries(inkPills)) b.toggleAttribute('data-active', id === state.ink);

    zoomInput.value = String(state.zoom);
    cropXInput.value = String(state.cropX);
    cropYInput.value = String(state.cropY);
    zoomValue.textContent = `${Number(state.zoom).toFixed(2)}×`;
    dateToggle.checked = !!state.showDate;
    dateInput.disabled = !state.showDate;
  }

  function renderCard(replayDevelop = false) {
    if (!activeImg || !stage) return;
    const composed = composePolaroid(activeImg, state);
    stage.setCard(composed, { replayDevelop, keepOrientation: !replayDevelop });
  }

  function scheduleRender() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => renderCard(false), 75);
  }

  // Event wiring
  uploadBtn.addEventListener('click', () => fileInput.click());

  async function handlePhotoFile(file) {
    if (!file) return;
    try {
      activeImg = await loadNormalizedImage(file, 1280);
      state.zoom = 1;
      state.cropX = 0;
      state.cropY = 0;
      syncControlUI();
      renderCard(true);
      showToast('照片已冲洗并开始显影');
    } catch (err) {
      showToast(err?.message || '照片读取失败，请换一张 JPEG/PNG');
    }
  }

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handlePhotoFile(file);
    fileInput.value = '';
  });

  // Drag & drop photo onto stage
  stageArea.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      dropHint.hidden = false;
    }
  });
  stageArea.addEventListener('dragleave', (e) => {
    if (!stageArea.contains(e.relatedTarget)) dropHint.hidden = true;
  });
  stageArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropHint.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) handlePhotoFile(file);
  });

  zoomInput.addEventListener('input', () => {
    state.zoom = Number(zoomInput.value);
    zoomValue.textContent = `${state.zoom.toFixed(2)}×`;
    scheduleRender();
  });
  cropXInput.addEventListener('input', () => {
    state.cropX = Number(cropXInput.value);
    scheduleRender();
  });
  cropYInput.addEventListener('input', () => {
    state.cropY = Number(cropYInput.value);
    scheduleRender();
  });

  dateToggle.addEventListener('change', () => {
    state.showDate = dateToggle.checked;
    syncControlUI();
    renderCard(false);
  });
  dateInput.addEventListener('input', () => {
    state.dateStamp = dateInput.value;
    scheduleRender();
  });

  captionInput.addEventListener('focus', () => stage?.setSide('front'));
  captionInput.addEventListener('input', () => {
    state.caption = captionInput.value;
    scheduleRender();
  });

  backNoteInput.addEventListener('focus', () => stage?.setSide('back'));
  backNoteInput.addEventListener('input', () => {
    state.backNote = backNoteInput.value;
    scheduleRender();
  });

  backMetaInput.addEventListener('focus', () => stage?.setSide('back'));
  backMetaInput.addEventListener('input', () => {
    state.backMeta = backMetaInput.value;
    scheduleRender();
  });

  flipPill.addEventListener('click', () => stage?.flip());
  devPill.addEventListener('click', () => stage?.replayDevelop());

  exportBtn.addEventListener('click', () => {
    if (!activeImg) return;
    const res = exportInteractiveHtml(activeImg, state);
    const kb = Math.round(res.bytes / 1024);
    showToast(`已导出 ${res.filename} (${kb} KB)`);
  });

  // Boot stage + initial photo
  try {
    await document.fonts?.load?.("600 44px 'Caveat'");
  } catch {
    // ignore
  }

  stage = createStage(canvas, {
    onReady: () => {
      stageLoading.hidden = true;
      canvas.dataset.ready = '';
    },
    onSide: (side) => {
      const isBack = side === 'back';
      const label = isBack ? '翻回正面' : '翻面查看';
      flipPill.toggleAttribute('data-on', isBack);
      flipPill.setAttribute('aria-pressed', String(isBack));
      flipPill.setAttribute('aria-label', label);
      flipPill.setAttribute('title', label);
    },
    onDevelop: (p) => {
      if (p < 0.98) {
        devBadge.textContent = `显影中 ${Math.round(p * 100)}% · 摇晃加快显影`;
        devBadge.hidden = false;
      } else {
        devBadge.hidden = true;
      }
    },
    onFail: () => {
      stageLoading.textContent = '当前浏览器不支持 WebGL 3D 渲染';
    },
  });

  if (stage && stage.isGyroSupported() && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
    gyroPill.hidden = false;
    let gyroOn = false;
    gyroPill.addEventListener('click', async () => {
      if (!gyroOn) {
        const ok = await stage.enableGyro();
        if (ok) {
          gyroOn = true;
          gyroPill.setAttribute('data-on', '');
        } else {
          showToast('未获得陀螺仪权限');
        }
      } else {
        stage.disableGyro();
        gyroOn = false;
        gyroPill.removeAttribute('data-on');
      }
    });
  }

  switchTab(activeTab);
  syncControlUI();

  try {
    activeImg = await loadNormalizedImage(SAMPLE_PHOTO_URL, 1280);
    renderCard(true);
  } catch (err) {
    console.error(err);
    stageLoading.textContent = '示例照片加载失败，请点击右上角上传照片';
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootStudio);
else bootStudio();
