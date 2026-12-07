import { FONT_CSS, VIEWER_JS } from './generated/export-assets.js';
import { FORMATS } from './formats.js';

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonSafe(s) {
  return s
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function scriptSafe(s) {
  return s.replace(/<\/script/gi, '<\\/script');
}

export function encodePhotoDataUrl(img, maxSide = 1280) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.88);
}

export function buildInteractiveHtml(img, state) {
  const format = FORMATS[state.format] || FORMATS['polaroid-600'];
  const title = state.caption?.trim() ? `${state.caption.trim()} · ${format.label}` : `Polaroid 3D · ${format.label}`;
  const payload = {
    state: { ...state },
    image: encodePhotoDataUrl(img, 1280),
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(title)}</title>
<style>
${FONT_CSS}
:root {
  --ink: #18171c;
  --muted: rgba(24, 23, 28, 0.56);
  --line: rgba(24, 23, 28, 0.08);
  --sans: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif;
  color-scheme: light;
}
html, body {
  margin: 0;
  height: 100%;
  background: radial-gradient(circle at 50% 35%, #ffffff 0%, #f3f2ef 100%);
  color: var(--ink);
  font-family: var(--sans);
}
.pv {
  position: fixed;
  inset: 0;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.pv-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  cursor: grab;
  opacity: 0;
  transition: opacity 0.5s ease;
}
.pv[data-ready] .pv-canvas { opacity: 1; }
.pv-canvas[data-grabbing] { cursor: grabbing; }
.pv-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  margin: 0;
  font-size: 13px;
  color: var(--muted);
  transition: opacity 0.35s ease;
}
.pv[data-ready] .pv-loading, .pv[data-failed] .pv-loading { opacity: 0; pointer-events: none; }
.pv-dev {
  position: absolute;
  top: max(18px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid var(--line);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--ink);
  pointer-events: none;
}
.pv-hint {
  position: absolute;
  left: 50%;
  bottom: calc(max(20px, env(safe-area-inset-bottom)) + 68px);
  transform: translateX(-50%);
  margin: 0;
  font-size: 12px;
  white-space: nowrap;
  color: var(--muted);
  pointer-events: none;
  transition: opacity 0.5s ease;
}
.pv:not([data-ready]) .pv-hint, .pv-hint[data-gone] { opacity: 0; }
.pv-dock {
  position: absolute;
  left: 50%;
  bottom: max(20px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--line);
  box-shadow: 0 12px 32px -12px rgba(24, 23, 28, 0.2);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.pv-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, transform 0.12s ease;
}
.pv-btn:hover { background: rgba(24, 23, 28, 0.06); }
.pv-btn:active { transform: scale(0.95); }
.pv-btn:focus { outline: none; }
.pv-btn:focus-visible { outline: 1.5px solid var(--ink); outline-offset: 2px; }
.pv-btn[data-on] { background: var(--ink); color: #ffffff; }
.pv-btn[hidden] { display: none; }
.pv-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px;
  box-sizing: border-box;
  overflow: auto;
}
.pv-fallback[hidden] { display: none; }
.pv-fallback img {
  max-width: min(380px, 90vw);
  max-height: 68vh;
  box-shadow: 0 18px 42px -16px rgba(24, 23, 28, 0.3);
}
.pv-fallback-note {
  max-width: 340px;
  margin: 0;
  text-align: center;
  white-space: pre-wrap;
  font-family: 'Caveat', cursive;
  font-size: 24px;
  line-height: 1.3;
}
</style>
</head>
<body>
<main class="pv">
  <canvas class="pv-canvas" aria-label="${escapeHtml(title)}"></canvas>
  <p class="pv-loading">正在显影中…</p>
  <div class="pv-dev" hidden>显影中…</div>
  <p class="pv-hint">拖拽旋转查看反光 · 点击或横向滑动翻面</p>
  <nav class="pv-dock" aria-label="相纸控制">
    <button type="button" class="pv-btn" data-act="flip" aria-pressed="false" aria-label="翻面查看" title="翻面查看"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/></svg></button>
    <button type="button" class="pv-btn" data-act="develop" aria-label="重播显影" title="重播显影"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="10" height="9.5" rx="0.8"/><path d="M12 8.2l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/></svg></button>
    <button type="button" class="pv-btn" data-act="gyro" hidden aria-label="体感光影" title="体感光影"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="4.5" width="7" height="15" rx="1.6" transform="rotate(-14 12 12)"/><path d="M5 9.5a8.5 8.5 0 0 0 0 5"/><path d="M19 9.5a8.5 8.5 0 0 1 0 5"/></svg></button>
  </nav>
  <div class="pv-fallback" hidden>
    <img alt="${escapeHtml(title)}">
    <p class="pv-fallback-note"></p>
  </div>
</main>
<script id="polaroid-data" type="application/json">${jsonSafe(JSON.stringify(payload))}</script>
<script>${scriptSafe(VIEWER_JS)}</script>
</body>
</html>`;
}

export function exportInteractiveHtml(img, state) {
  const html = buildInteractiveHtml(img, state);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const filename = `polaroid-${state.format}-${ymd}.html`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename, bytes: blob.size, html };
}
