import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

function fontCss() {
  const faces = [
    {
      file: './assets/fonts/caveat-latin-ext.woff2',
      range: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
    {
      file: './assets/fonts/caveat-latin.woff2',
      range: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ];
  return faces
    .map((f) => {
      const b64 = readFileSync(new URL(f.file, import.meta.url)).toString('base64');
      return `@font-face{font-family:'Caveat';font-style:normal;font-weight:400 700;font-display:swap;src:url('data:font/woff2;base64,${b64}') format('woff2');unicode-range:${f.range};}`;
    })
    .join('\n');
}

mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
mkdirSync(new URL('./src/generated/', import.meta.url), { recursive: true });

// 1. Build standalone viewer runtime (bundled into exported single-file HTMLs)
await build({
  entryPoints: ['src/viewer.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  legalComments: 'none',
  outfile: 'dist/viewer.min.js',
  logLevel: 'info',
});

const viewerJs = readFileSync(new URL('./dist/viewer.min.js', import.meta.url), 'utf8');
const cssFonts = fontCss();
const sampleB64 = readFileSync(new URL('./assets/sample.jpg', import.meta.url)).toString('base64');
const sampleUrl = `data:image/jpeg;base64,${sampleB64}`;

// 2. Emit generated assets for studio + exporter
writeFileSync(
  new URL('./src/generated/export-assets.js', import.meta.url),
  `export const VIEWER_JS = ${JSON.stringify(viewerJs)};\nexport const FONT_CSS = ${JSON.stringify(cssFonts)};\nexport const SAMPLE_PHOTO_URL = ${JSON.stringify(sampleUrl)};\n`,
  'utf8'
);

// 3. Build studio app bundle
await build({
  entryPoints: ['src/studio.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  legalComments: 'none',
  outfile: 'dist/studio.min.js',
  logLevel: 'info',
});

// 4. Write dist/index.html
const indexHtml = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Polaroid 3D · 拍立得交互相纸工坊</title>
<meta name="description" content="上传照片生成可互动 3D 拍立得与 Instax 相纸，支持 4 种标准相纸尺寸、真实显影、翻面留言与单文件 HTML 导出。">
<style>
${cssFonts}
:root {
  --bg: #f6f5f2;
  --surface: #ffffff;
  --surface-2: #efede8;
  --ink: #17161b;
  --muted: rgba(23, 22, 27, 0.56);
  --line: rgba(23, 22, 27, 0.09);
  --accent: #18171c;
  --sans: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', system-ui, sans-serif;
  color-scheme: light;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  height: 100%;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--sans);
  overflow: hidden;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
#app {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  width: 100%;
  overflow: hidden;
}
.topbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
  background: rgba(255, 255, 255, 0.85);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  z-index: 5;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  min-width: 0;
}
.brand-dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: linear-gradient(135deg, #ff5e57, #ffbe3b 50%, #2ec4b6);
  flex: none;
}
.brand-tag {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.12s ease, background 0.2s ease;
}
.btn:active { transform: scale(0.97); }
.btn-soft {
  background: var(--surface-2);
  color: var(--ink);
  border-color: var(--line);
}
.btn-primary {
  background: var(--accent);
  color: #ffffff;
}
.btn.full { width: 100%; height: 40px; }

.workspace {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.stage-area {
  position: relative;
  flex: 1 1 auto;
  min-height: 250px;
  background: radial-gradient(circle at 50% 42%, #ffffff 0%, #efede8 100%);
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
}
.stage-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  cursor: grab;
  opacity: 0;
  transition: opacity 0.45s ease;
}
.stage-canvas[data-ready] { opacity: 1; }
.stage-canvas[data-grabbing] { cursor: grabbing; }
.stage-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  margin: 0;
  font-size: 13px;
  color: var(--muted);
}
.stage-badge {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--line);
  pointer-events: none;
}
.stage-pills {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--line);
  box-shadow: 0 10px 26px -12px rgba(23, 22, 27, 0.22);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.pill-btn {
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
.pill-btn:hover { background: rgba(23, 22, 27, 0.06); }
.pill-btn:active { transform: scale(0.95); }
.pill-btn:focus { outline: none; }
.pill-btn:focus-visible { outline: 1.5px solid var(--ink); outline-offset: 2px; }
.pill-btn[data-on] { background: var(--ink); color: #ffffff; }
.pill-btn[hidden] { display: none; }
.toast {
  position: absolute;
  left: 50%;
  bottom: 58px;
  transform: translateX(-50%);
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(23, 22, 27, 0.88);
  color: #ffffff;
  font-size: 12px;
  white-space: nowrap;
  pointer-events: none;
}
.drop-overlay {
  position: absolute;
  inset: 12px;
  border: 2px dashed rgba(23, 22, 27, 0.35);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.86);
  display: grid;
  place-items: center;
  font-size: 14px;
  font-weight: 600;
  pointer-events: none;
}
.drop-overlay[hidden], .toast[hidden], .stage-badge[hidden] { display: none; }

.controls {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  max-height: 44dvh;
  background: var(--surface);
  border-top: 1px solid var(--line);
  padding-bottom: env(safe-area-inset-bottom);
}
.tabs {
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border-bottom: 1px solid var(--line);
  padding: 0 8px;
}
.tab-btn {
  height: 42px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.tab-btn[data-active] {
  color: var(--ink);
  border-bottom-color: var(--ink);
}
.panel-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 12px 16px 16px;
  -webkit-overflow-scrolling: touch;
}
.tab-panel[hidden] { display: none; }
.field { margin-bottom: 14px; }
.field:last-child { margin-bottom: 0; }
.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.field-head-right { display: flex; align-items: center; gap: 10px; }
.field-label {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.field-head .field-label { margin-bottom: 0; }

.format-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.format-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 9px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.format-card[data-active] {
  border-color: var(--ink);
  background: #ffffff;
  box-shadow: 0 4px 14px -8px rgba(23, 22, 27, 0.35);
}
.format-mini {
  display: block;
  height: 20px;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  opacity: 0.72;
}
.format-title { font-size: 12px; font-weight: 700; }
.format-meta { font-size: 11px; color: var(--muted); }

.swatch-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.swatch {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--ink);
  font-size: 12px;
  cursor: pointer;
}
.swatch[data-active] { border-color: var(--ink); background: #ffffff; font-weight: 600; }
.swatch-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.16);
  flex: none;
}
.swatch-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.chip-btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--ink);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.chip-btn[data-active] {
  background: var(--ink);
  color: #ffffff;
  border-color: var(--ink);
}

.slider-row {
  display: grid;
  grid-template-columns: 38px 1fr;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--muted);
}
.slider-row input[type="range"] { width: 100%; accent-color: var(--ink); }
.range-val { font-size: 12px; font-weight: 600; }
.link-btn {
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
}
.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.text-input, .text-area {
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--ink);
  font-family: inherit;
  font-size: 14px;
}
.text-area { resize: vertical; line-height: 1.4; }
.text-input:disabled { opacity: 0.45; }

@media (max-width: 520px) {
  .brand-tag { display: none; }
}

@media (min-width: 860px) {
  .workspace { flex-direction: row; }
  .stage-area { flex: 1 1 auto; height: auto; }
  .controls {
    width: 372px;
    max-height: none;
    border-top: 0;
    border-left: 1px solid var(--line);
  }
}
</style>
</head>
<body>
<div id="app"></div>
<script src="./studio.min.js"></script>
</body>
</html>
`;

writeFileSync(new URL('./dist/index.html', import.meta.url), indexHtml, 'utf8');

const sizes = ['viewer.min.js', 'studio.min.js', 'index.html'].map((name) => {
  const bytes = readFileSync(new URL(`./dist/${name}`, import.meta.url)).byteLength;
  return `dist/${name}: ${(bytes / 1024).toFixed(1)} KB`;
});
console.log('Built polaroid-3d ->', sizes.join(' | '));
