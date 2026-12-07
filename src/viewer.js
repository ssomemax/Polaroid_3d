import { composePolaroid, loadNormalizedImage } from './composer.js';
import { createStage } from './stage.js';

async function mountViewer(root, payload) {
  const canvas = root.querySelector('.pv-canvas');
  const flipBtn = root.querySelector('[data-act="flip"]');
  const devBtn = root.querySelector('[data-act="develop"]');
  const gyroBtn = root.querySelector('[data-act="gyro"]');
  const hint = root.querySelector('.pv-hint');
  const devStatus = root.querySelector('.pv-dev');
  const fallback = root.querySelector('.pv-fallback');

  let composed = null;
  const showFallback = () => {
    root.dataset.failed = '';
    if (!fallback) return;
    fallback.hidden = false;
    const imgEl = fallback.querySelector('img');
    const noteEl = fallback.querySelector('.pv-fallback-note');
    if (imgEl) imgEl.src = composed ? composed.frontMap.toDataURL('image/jpeg', 0.9) : payload.image;
    if (noteEl) noteEl.textContent = payload.state?.backNote || payload.state?.caption || '';
  };

  try {
    await document.fonts?.load?.("600 44px 'Caveat'");
  } catch {
    // Fallback gracefully to system handwriting/sans fonts.
  }

  try {
    const img = await loadNormalizedImage(payload.image, 1280);
    composed = composePolaroid(img, payload.state);
  } catch (err) {
    console.error(err);
    showFallback();
    return;
  }

  let touched = false;
  const hideHint = () => {
    if (touched || !hint) return;
    touched = true;
    hint.dataset.gone = '';
  };

  const stage = createStage(canvas, {
    onReady: () => {
      root.dataset.ready = '';
    },
    onSide: (side) => {
      if (flipBtn) {
        const isBack = side === 'back';
        const label = isBack ? '翻回正面' : '翻面查看';
        flipBtn.toggleAttribute('data-on', isBack);
        flipBtn.setAttribute('aria-pressed', String(isBack));
        flipBtn.setAttribute('aria-label', label);
        flipBtn.setAttribute('title', label);
      }
      hideHint();
    },
    onDevelop: (p) => {
      if (!devStatus) return;
      if (p < 0.98) {
        devStatus.textContent = `显影中 ${Math.round(p * 100)}% · 摇晃加快显影`;
        devStatus.hidden = false;
      } else {
        devStatus.hidden = true;
      }
    },
    onFail: showFallback,
  });

  if (!stage) return;
  stage.setCard(composed, { replayDevelop: true });

  flipBtn?.addEventListener('click', () => stage.flip());
  devBtn?.addEventListener('click', () => stage.replayDevelop());
  canvas.addEventListener('pointerdown', hideHint, { once: true });

  if (gyroBtn) {
    if (stage.isGyroSupported() && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
      gyroBtn.hidden = false;
      let on = false;
      gyroBtn.addEventListener('click', async () => {
        if (!on) {
          const ok = await stage.enableGyro();
          if (ok) {
            on = true;
            gyroBtn.setAttribute('data-on', '');
          }
        } else {
          stage.disableGyro();
          on = false;
          gyroBtn.removeAttribute('data-on');
        }
      });
    } else {
      gyroBtn.hidden = true;
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target?.closest?.('button, a, input, textarea')) return;
    if (e.key === 't' || e.key === 'T' || e.key === ' ') {
      e.preventDefault();
      stage.flip();
    } else if (e.key === 'r' || e.key === 'R') {
      stage.replayDevelop();
    }
  });
}

function boot() {
  const el = document.getElementById('polaroid-data');
  const root = document.querySelector('.pv');
  if (!el || !root) return;
  const payload = JSON.parse(el.textContent);
  mountViewer(root, payload);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
