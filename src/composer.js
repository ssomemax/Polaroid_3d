import { FILTERS, FORMATS, FRAMES, INKS } from './formats.js';

const LONG_SIDE = 1120;
const HAND_FONT = "'Caveat', 'PingFang SC', 'Hiragino Sans GB', 'STKaiti', 'Microsoft YaHei', cursive";
const SANS_FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif";
const MONO_FONT = "'Courier New', 'SF Mono', ui-monospace, monospace";
const CJK_NO_START = /^[,，。．.！!？?、；;：:」』】）》〉\]\)]$/;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function roundedRectSdf(px, py, rx, ry, rw, rh, r) {
  const cx = rx + rw * 0.5;
  const cy = ry + rh * 0.5;
  const hx = rw * 0.5 - r;
  const hy = rh * 0.5 - r;
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Wraps paragraphs by pixel width, keeping CJK punctuation off line starts.
function wrapLines(ctx, text, maxWidth, fontSize, fontFamily) {
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
  const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    let current = '';
    const tokens = trimmed.split(/(\s+)/);
    for (const token of tokens) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        if (current && ctx.measureText(`${current} `).width <= maxWidth) {
          current += ' ';
        }
        continue;
      }
      const candidate = current ? `${current}${token}` : token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }
      // If token alone overflows (CJK or long word), split char-by-char.
      if (ctx.measureText(token).width > maxWidth) {
        for (const ch of token) {
          if (!current) {
            current = ch;
            continue;
          }
          if (ctx.measureText(current + ch).width <= maxWidth) {
            current += ch;
          } else if (CJK_NO_START.test(ch)) {
            lines.push(current + ch);
            current = '';
          } else {
            lines.push(current.trimEnd());
            current = ch;
          }
        }
      } else {
        if (current) lines.push(current.trimEnd());
        current = token;
      }
    }
    if (current) lines.push(current.trimEnd());
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function fitTextBlock(ctx, text, maxWidth, maxHeight, startSize, minSize, lineHeight, fontFamily) {
  let size = startSize;
  let lines = [];
  while (size >= minSize) {
    lines = wrapLines(ctx, text, maxWidth, size, fontFamily);
    if (lines.length * size * lineHeight <= maxHeight) break;
    size = Math.max(minSize, size * 0.92);
    if (size === minSize) {
      lines = wrapLines(ctx, text, maxWidth, size, fontFamily);
      break;
    }
  }
  const maxLines = Math.max(1, Math.floor(maxHeight / (size * lineHeight)));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[…\s]+$/, '')}…`;
  }
  return { lines, size, step: size * lineHeight };
}

function drawFilteredImage(ctx, img, dx, dy, dw, dh, filterId) {
  const canFilter = typeof ctx.filter === 'string';
  ctx.save();
  if (canFilter) {
    if (filterId === 'instax') ctx.filter = 'contrast(1.06) saturate(1.12) brightness(1.03)';
    else if (filterId === 'polaroid') ctx.filter = 'contrast(0.95) saturate(0.88) sepia(0.16) brightness(1.02)';
    else if (filterId === 'bw') ctx.filter = 'grayscale(1) contrast(1.14) brightness(1.02)';
    else if (filterId === 'leak') ctx.filter = 'contrast(0.96) saturate(1.06) sepia(0.1)';
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  // Cross-browser Canvas 2D fallback / extra film look (works even when ctx.filter is ignored).
  if (filterId === 'bw') {
    if (!canFilter) {
      const id = ctx.getImageData(Math.max(0, Math.floor(dx)), Math.max(0, Math.floor(dy)), Math.ceil(dw), Math.ceil(dh));
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const g = Math.min(255, Math.max(0, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] - 128) * 1.14 + 132));
        d[i] = d[i + 1] = d[i + 2] = g;
      }
      ctx.putImageData(id, Math.max(0, Math.floor(dx)), Math.max(0, Math.floor(dy)));
    }
    ctx.save();
    const vg = ctx.createRadialGradient(dx + dw * 0.5, dy + dh * 0.5, Math.min(dw, dh) * 0.28, dx + dw * 0.5, dy + dh * 0.5, Math.max(dw, dh) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(10,12,16,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  } else if (filterId === 'instax') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(205, 240, 232, 0.24)';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  } else if (filterId === 'polaroid') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(248, 214, 160, 0.28)';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.globalCompositeOperation = 'source-over';
    const vg = ctx.createRadialGradient(dx + dw * 0.5, dy + dh * 0.48, Math.min(dw, dh) * 0.26, dx + dw * 0.5, dy + dh * 0.5, Math.max(dw, dh) * 0.72);
    vg.addColorStop(0, 'rgba(42, 30, 18, 0)');
    vg.addColorStop(1, 'rgba(42, 30, 18, 0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  } else if (filterId === 'leak') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g1 = ctx.createRadialGradient(dx + dw * 0.08, dy + dh * 0.14, 4, dx + dw * 0.08, dy + dh * 0.14, Math.max(dw, dh) * 0.62);
    g1.addColorStop(0, 'rgba(255, 138, 64, 0.55)');
    g1.addColorStop(0.45, 'rgba(248, 92, 118, 0.22)');
    g1.addColorStop(1, 'rgba(255, 120, 60, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(dx, dy, dw, dh);
    const g2 = ctx.createRadialGradient(dx + dw * 0.94, dy + dh * 0.88, 2, dx + dw * 0.94, dy + dh * 0.88, Math.max(dw, dh) * 0.42);
    g2.addColorStop(0, 'rgba(255, 196, 110, 0.34)');
    g2.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  }
}

function drawCaptionInto(ctx, text, cx, cy, maxWidth, maxHeight, fontSize, fillStyle) {
  const layout = fitTextBlock(ctx, text, maxWidth, maxHeight, fontSize, Math.max(18, fontSize * 0.55), 1.14, HAND_FONT);
  if (!layout.lines.length) return;
  ctx.save();
  ctx.font = `600 ${layout.size}px ${HAND_FONT}`;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = cy - ((layout.lines.length - 1) * layout.step) * 0.5;
  layout.lines.forEach((line, i) => {
    ctx.save();
    ctx.translate(cx + Math.sin(i * 1.9 + 0.4) * 1.5, startY + i * layout.step);
    ctx.rotate(Math.sin(i * 2.4 + 1.1) * 0.008);
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

function drawMultilineNoteInto(ctx, text, cx, cy, maxWidth, maxHeight, startSize, fillStyle) {
  const layout = fitTextBlock(ctx, text, maxWidth, maxHeight, startSize, 22, 1.24, HAND_FONT);
  if (!layout.lines.length) return;
  ctx.save();
  ctx.font = `500 ${layout.size}px ${HAND_FONT}`;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = cy - ((layout.lines.length - 1) * layout.step) * 0.5;
  layout.lines.forEach((line, i) => {
    if (!line) return;
    ctx.save();
    ctx.translate(cx + Math.sin(i * 1.7 + 0.6) * layout.size * 0.04, startY + i * layout.step);
    ctx.rotate(Math.sin(i * 2.1 + 0.9) * 0.012);
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

export async function loadNormalizedImage(source, maxSide = 1280) {
  let drawable = null;
  let iw = 0;
  let ih = 0;

  if (typeof source === 'string') {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取该图片'));
      el.src = source;
    });
    drawable = img;
    iw = img.naturalWidth || img.width;
    ih = img.naturalHeight || img.height;
  } else {
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(source, { imageOrientation: 'from-image' });
        drawable = bmp;
        iw = bmp.width;
        ih = bmp.height;
      } catch {
        drawable = null;
      }
    }
    if (!drawable) {
      const url = URL.createObjectURL(source);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('无法解码图片文件'));
          el.src = url;
        });
        drawable = img;
        iw = img.naturalWidth || img.width;
        ih = img.naturalHeight || img.height;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawable, 0, 0, w, h);
  if (typeof drawable.close === 'function') drawable.close();
  return canvas;
}

export function composePolaroid(img, state) {
  const format = FORMATS[state.format] || FORMATS['polaroid-600'];
  const frame = FRAMES[state.frame] || FRAMES.classic;
  const filter = FILTERS[state.filter] ? state.filter : 'none';
  const inkSpec = INKS[state.ink] || INKS.marker;

  const [pmw, pmh] = format.paperMm;
  const pxPerMm = LONG_SIDE / Math.max(pmw, pmh);
  const w = Math.round(pmw * pxPerMm);
  const h = Math.round(pmh * pxPerMm);

  const wx = Math.round(format.marginsMm.left * pxPerMm);
  const wy = Math.round(format.marginsMm.top * pxPerMm);
  const ww = Math.round(format.windowMm[0] * pxPerMm);
  const wh = Math.round(format.windowMm[1] * pxPerMm);
  const winR = Math.max(2, format.windowRadiusMm * pxPerMm);

  // 1. Front color map
  const frontMap = makeCanvas(w, h);
  const fctx = frontMap.getContext('2d');
  const [fr, fg, fb] = frame.rgb;
  fctx.fillStyle = `rgb(${fr}, ${fg}, ${fb})`;
  fctx.fillRect(0, 0, w, h);

  // Subtle ambient edge shading on the stock
  const stockShade = fctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  stockShade.addColorStop(0, 'rgba(255,255,255,0.03)');
  stockShade.addColorStop(1, 'rgba(0,0,0,0.045)');
  fctx.fillStyle = stockShade;
  fctx.fillRect(0, 0, w, h);

  // Clip photo window & draw cover-fitted image with crop/zoom
  fctx.save();
  roundedRectPath(fctx, wx, wy, ww, wh, winR);
  fctx.clip();

  fctx.fillStyle = '#181a1d';
  fctx.fillRect(wx, wy, ww, wh);

  if (img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const baseScale = Math.max(ww / iw, wh / ih);
    const zoom = Math.min(2.6, Math.max(1, Number(state.zoom) || 1));
    const dw = iw * baseScale * zoom;
    const dh = ih * baseScale * zoom;
    const slackX = Math.max(0, (dw - ww) * 0.5);
    const slackY = Math.max(0, (dh - wh) * 0.5);
    const panX = Math.max(-1, Math.min(1, Number(state.cropX) || 0));
    const panY = Math.max(-1, Math.min(1, Number(state.cropY) || 0));
    const dx = wx + (ww - dw) * 0.5 + panX * slackX;
    const dy = wy + (wh - dh) * 0.5 + panY * slackY;
    drawFilteredImage(fctx, img, dx, dy, dw, dh, filter);
  }

  // Recessed inner bevel shadow inside the photo window
  fctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
  fctx.lineWidth = Math.max(4, pxPerMm * 0.45);
  roundedRectPath(fctx, wx, wy, ww, wh, winR);
  fctx.stroke();

  // Soft top/left shadow cast by frame lip onto glossy photo
  const topLip = fctx.createLinearGradient(0, wy, 0, wy + pxPerMm * 1.4);
  topLip.addColorStop(0, 'rgba(0,0,0,0.22)');
  topLip.addColorStop(1, 'rgba(0,0,0,0)');
  fctx.fillStyle = topLip;
  fctx.fillRect(wx, wy, ww, pxPerMm * 1.5);

  const leftLip = fctx.createLinearGradient(wx, 0, wx + pxPerMm * 1.1, 0);
  leftLip.addColorStop(0, 'rgba(0,0,0,0.14)');
  leftLip.addColorStop(1, 'rgba(0,0,0,0)');
  fctx.fillStyle = leftLip;
  fctx.fillRect(wx, wy, pxPerMm * 1.2, wh);

  // Vintage quartz date stamp at bottom-right inside photo window
  if (state.showDate && String(state.dateStamp || '').trim()) {
    const stamp = String(state.dateStamp).trim();
    const stampSize = Math.max(18, Math.round(ww * 0.042));
    fctx.save();
    fctx.font = `700 ${stampSize}px ${MONO_FONT}`;
    fctx.textAlign = 'right';
    fctx.textBaseline = 'bottom';
    fctx.shadowColor = 'rgba(255, 108, 28, 0.72)';
    fctx.shadowBlur = 8;
    fctx.fillStyle = 'rgba(255, 134, 46, 0.92)';
    fctx.fillText(stamp, wx + ww - Math.round(ww * 0.042), wy + wh - Math.round(wh * 0.036));
    fctx.restore();
  }
  fctx.restore();

  // Subtle outer bevel highlight on the bottom/right inner window rim
  fctx.save();
  fctx.strokeStyle = 'rgba(255,255,255,0.22)';
  fctx.lineWidth = 1.5;
  roundedRectPath(fctx, wx + 0.5, wy + 0.5, ww - 1, wh - 1, winR);
  fctx.stroke();
  fctx.restore();

  // Chin caption
  const captionText = String(state.caption || '').trim();
  const chinTop = wy + wh;
  const chinH = h - chinTop;
  const chinTextColor = inkSpec.foil
    ? `rgb(${inkSpec.ink[0]}, ${inkSpec.ink[1]}, ${inkSpec.ink[2]})`
    : frame.ink;
  const captionFontSize = Math.max(30, Math.min(62, Math.round(chinH * 0.34)));

  // Auxiliary text canvas for foil mask (avoids premultiplied alpha issues)
  const frontFoilText = makeCanvas(w, h);
  if (captionText) {
    const padX = Math.max(24, format.marginsMm.left * pxPerMm * 1.5);
    drawCaptionInto(fctx, captionText, w * 0.5, chinTop + chinH * 0.49, w - padX * 2, chinH * 0.76, captionFontSize, chinTextColor);
    if (inkSpec.foil) {
      const tctx = frontFoilText.getContext('2d');
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, w, h);
      drawCaptionInto(tctx, captionText, w * 0.5, chinTop + chinH * 0.49, w - padX * 2, chinH * 0.76, captionFontSize, '#ffffff');
    }
  }

  // 2. Front material mask: R=foil, G=gloss, B=isPhoto(develop), A=height(bevel)
  const frontMask = makeCanvas(w, h);
  const fmCtx = frontMask.getContext('2d');
  const fmData = fmCtx.createImageData(w, h);
  const out = fmData.data;
  const foilData = inkSpec.foil ? frontFoilText.getContext('2d').getImageData(0, 0, w, h).data : null;
  const frameGloss = format.brand === 'instax' ? 68 : 44;

  const band = 5;
  const x0 = wx - band;
  const y0 = wy - band;
  const x1 = wx + ww + band;
  const y1 = wy + wh + band;

  for (let y = 0; y < h; y++) {
    const inBandY = y >= y0 && y <= y1;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const idx = (rowOff + x) * 4;
      const foil = foilData ? foilData[idx] : 0;
      if (inBandY && x >= x0 && x <= x1) {
        const sd = roundedRectSdf(x + 0.5, y + 0.5, wx, wy, ww, wh, winR);
        // Inside window: sd < 0 -> t = 1; outside frame: sd > 0 -> t = 0
        const t = 1 - smoothstep(-2.4, 2.4, sd);
        const photoMask = sd <= 0.5 ? Math.round(255 * (1 - smoothstep(-1.5, 0.5, sd))) : 0;
        out[idx] = foil;
        out[idx + 1] = Math.round(frameGloss + (255 - frameGloss) * t);
        out[idx + 2] = photoMask;
        out[idx + 3] = Math.round(148 + (96 - 148) * t);
      } else {
        out[idx] = foil;
        out[idx + 1] = frameGloss;
        out[idx + 2] = 0;
        out[idx + 3] = 148;
      }
    }
  }
  fmCtx.putImageData(fmData, 0, 0);

  // 3. Back color map & back mask
  const isDarkBack = state.backStyle === 'dark' || (state.backStyle === 'auto' && format.defaultBack === 'dark');
  const backMap = makeCanvas(w, h);
  const bctx = backMap.getContext('2d');
  const backBaseRgb = isDarkBack ? [31, 32, 37] : [245, 244, 240];
  bctx.fillStyle = `rgb(${backBaseRgb[0]}, ${backBaseRgb[1]}, ${backBaseRgb[2]})`;
  bctx.fillRect(0, 0, w, h);

  // Authentic instant-film back structural details (chemical pod seam / roller rails / spec text)
  bctx.save();
  if (isDarkBack) {
    // Subtle lower-third seam line + upper emulsion boundary
    const seamY = Math.round(h * 0.77);
    bctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    bctx.fillRect(Math.round(w * 0.06), seamY, Math.round(w * 0.88), 2);
    bctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    bctx.fillRect(Math.round(w * 0.06), seamY + 2, Math.round(w * 0.88), 1);

    const topRailY = Math.round(h * 0.075);
    bctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    bctx.fillRect(Math.round(w * 0.08), topRailY, Math.round(w * 0.84), 1);

    bctx.font = `600 ${Math.max(12, Math.round(w * 0.017))}px ${SANS_FONT}`;
    bctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(format.specCode, w * 0.5, Math.round(h * 0.89));
  } else {
    // Instax / light back subtle top/bottom exposure rails
    bctx.fillStyle = 'rgba(20, 20, 24, 0.055)';
    bctx.fillRect(Math.round(w * 0.07), Math.round(h * 0.09), Math.round(w * 0.86), 2);
    bctx.fillRect(Math.round(w * 0.07), Math.round(h * 0.82), Math.round(w * 0.86), 2);

    bctx.font = `600 ${Math.max(12, Math.round(w * 0.017))}px ${SANS_FONT}`;
    bctx.fillStyle = 'rgba(24, 22, 28, 0.34)';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(format.specCode, w * 0.5, Math.round(h * 0.89));
  }
  bctx.restore();

  const noteText = String(state.backNote || '').trim();
  const metaText = String(state.backMeta || '').trim();
  const backInkColor = inkSpec.foil
    ? `rgb(${inkSpec.ink[0]}, ${inkSpec.ink[1]}, ${inkSpec.ink[2]})`
    : isDarkBack
      ? '#eceae3'
      : '#28262d';

  const backFoilText = makeCanvas(w, h);
  const btCtx = backFoilText.getContext('2d');
  if (inkSpec.foil) {
    btCtx.fillStyle = '#000000';
    btCtx.fillRect(0, 0, w, h);
  }

  if (noteText) {
    const noteW = w * 0.76;
    const noteH = h * 0.50;
    const noteY = h * 0.43;
    const startNoteSize = Math.round(Math.min(w, h) * 0.068);
    drawMultilineNoteInto(bctx, noteText, w * 0.5, noteY, noteW, noteH, startNoteSize, backInkColor);
    if (inkSpec.foil) {
      drawMultilineNoteInto(btCtx, noteText, w * 0.5, noteY, noteW, noteH, startNoteSize, '#ffffff');
    }
  }

  if (metaText) {
    const metaSize = Math.max(14, Math.round(w * 0.022));
    const metaColor = inkSpec.foil
      ? backInkColor
      : isDarkBack
        ? 'rgba(236, 234, 227, 0.58)'
        : 'rgba(40, 38, 45, 0.56)';
    bctx.save();
    bctx.font = `600 ${metaSize}px ${SANS_FONT}`;
    bctx.fillStyle = metaColor;
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(metaText.toUpperCase(), w * 0.5, Math.round(h * 0.845));
    bctx.restore();
    if (inkSpec.foil) {
      btCtx.save();
      btCtx.font = `600 ${metaSize}px ${SANS_FONT}`;
      btCtx.fillStyle = '#ffffff';
      btCtx.textAlign = 'center';
      btCtx.textBaseline = 'middle';
      btCtx.fillText(metaText.toUpperCase(), w * 0.5, Math.round(h * 0.845));
      btCtx.restore();
    }
  }

  const backMask = makeCanvas(w, h);
  const bmCtx = backMask.getContext('2d');
  const bmData = bmCtx.createImageData(w, h);
  const bout = bmData.data;
  const bFoilData = inkSpec.foil ? btCtx.getImageData(0, 0, w, h).data : null;
  for (let i = 0; i < bout.length; i += 4) {
    bout[i] = bFoilData ? bFoilData[i] : 0;
    bout[i + 1] = 38;
    bout[i + 2] = 0;
    bout[i + 3] = 128;
  }
  bmCtx.putImageData(bmData, 0, 0);

  return {
    frontMap,
    frontMask,
    backMap,
    backMask,
    width: w,
    height: h,
    format,
    inkSpec,
    edgeRgb: frame.rgb,
  };
}
