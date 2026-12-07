import * as THREE from 'three';
import { CARD_FRAG, CARD_VERT, RIM_FRAG, RIM_VERT, SHADOW_FRAG, SHADOW_VERT } from './shaders.js';

const FOV = 30;
const DEVELOP_DURATION = 12;
const EJECT_DURATION = 0.9;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// Deterministic CCW rounded-rectangle contour (centered at 0,0) for clean face UVs & side rim.
function buildRoundedRectPoints(w, h, r, cornerSteps = 8) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw * 0.45, hh * 0.45);
  const corners = [
    { cx: hw - rr, cy: -hh + rr, a0: -Math.PI * 0.5, a1: 0 },
    { cx: hw - rr, cy: hh - rr, a0: 0, a1: Math.PI * 0.5 },
    { cx: -hw + rr, cy: hh - rr, a0: Math.PI * 0.5, a1: Math.PI },
    { cx: -hw + rr, cy: -hh + rr, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  const pts = [];
  for (const c of corners) {
    for (let i = 0; i <= cornerSteps; i++) {
      const a = lerp(c.a0, c.a1, i / cornerSteps);
      pts.push(new THREE.Vector2(c.cx + Math.cos(a) * rr, c.cy + Math.sin(a) * rr));
    }
  }
  return pts;
}

function createFaceGeometry(pts, w, h) {
  const shape = new THREE.Shape(pts);
  const geom = new THREE.ShapeGeometry(shape);
  const pos = geom.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + w * 0.5) / w;
    uv[i * 2 + 1] = (pos.getY(i) + h * 0.5) / h;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.computeVertexNormals();
  return geom;
}

function createRimGeometry(pts, thick) {
  const n = pts.length;
  const halfZ = thick * 0.5;
  const positions = new Float32Array(n * 2 * 3);
  const normals = new Float32Array(n * 2 * 3);
  const indices = [];

  for (let i = 0; i < n; i++) {
    const pPrev = pts[(i - 1 + n) % n];
    const pCurr = pts[i];
    const pNext = pts[(i + 1) % n];
    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const len = Math.hypot(dx, dy) || 1;
    // Outward normal for CCW contour in XY plane
    const nx = dy / len;
    const ny = -dx / len;

    const v0 = i * 2;
    const v1 = v0 + 1;
    positions[v0 * 3] = pCurr.x;
    positions[v0 * 3 + 1] = pCurr.y;
    positions[v0 * 3 + 2] = halfZ;

    positions[v1 * 3] = pCurr.x;
    positions[v1 * 3 + 1] = pCurr.y;
    positions[v1 * 3 + 2] = -halfZ;

    normals[v0 * 3] = nx;
    normals[v0 * 3 + 1] = ny;
    normals[v0 * 3 + 2] = 0;

    normals[v1 * 3] = nx;
    normals[v1 * 3 + 1] = ny;
    normals[v1 * 3 + 2] = 0;

    const next = (i + 1) % n;
    const n0 = next * 2;
    const n1 = n0 + 1;
    indices.push(v0, v1, n0, v1, n1, n0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

function makeCanvasTexture(canvas, linearFilter = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = linearFilter ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = linearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createStage(canvas, callbacks = {}) {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    callbacks.onFail?.(err);
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 25);
  camera.position.set(0, 0, 5.2);

  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  const shadowMat = new THREE.ShaderMaterial({
    uniforms: {
      uHalfSize: { value: new THREE.Vector2(0.5, 0.6) },
      uRadius: { value: 0.02 },
      uBlur: { value: 0.24 },
      uStrength: { value: 0.22 },
    },
    vertexShader: SHADOW_VERT,
    fragmentShader: SHADOW_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadowMesh.position.set(0.04, -0.06, -0.62);
  scene.add(shadowMesh);

  let frontMesh = null;
  let backMesh = null;
  let rimMesh = null;
  let activeTextures = [];
  let activeGeometries = [];
  let activeMaterials = [];
  let cardWorldW = 1;
  let cardWorldH = 1.2;

  const state = {
    side: 'front', // 'front' | 'back'
    targetRy: 0,
    ry: 0,
    rx: 0,
    targetRx: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragLastX: 0,
    dragLastY: 0,
    dragStartRy: 0,
    dragMoved: false,
    pointerNx: 0,
    pointerNy: 0,
    pointerOver: false,
    lightX: -0.35,
    lightY: 0.48,
    develop: reducedMotion ? 1 : 0,
    ejectAge: reducedMotion ? EJECT_DURATION : 0,
    gyroOn: false,
    gyroRx: 0,
    gyroRy: 0,
    gyroBaseBeta: null,
    gyroBaseGamma: null,
    disposed: false,
    readyFired: false,
  };

  function updateCameraFit() {
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 320;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const vFovRad = (FOV * Math.PI) / 180;
    const tanHalfV = Math.tan(vFovRad * 0.5);
    const tanHalfH = tanHalfV * camera.aspect;
    // Reserve generous breathing room so horizontal 3D flip never clips corners
    const distV = (cardWorldH * 0.72) / tanHalfV;
    const distH = (cardWorldW * 0.78) / tanHalfH;
    const diag = Math.hypot(cardWorldW, cardWorldH) * 0.56;
    const distDiag = diag / Math.min(tanHalfV, tanHalfH);
    camera.position.z = Math.max(3.1, distV, distH, distDiag * 0.85);
  }

  function clearMeshes() {
    for (const m of [frontMesh, backMesh, rimMesh]) {
      if (m) cardGroup.remove(m);
    }
    frontMesh = backMesh = rimMesh = null;
    for (const t of activeTextures) t.dispose();
    for (const g of activeGeometries) g.dispose();
    for (const m of activeMaterials) m.dispose();
    activeTextures = [];
    activeGeometries = [];
    activeMaterials = [];
  }

  function setCard(composed, options = {}) {
    const { replayDevelop = false, keepOrientation = false } = options;
    clearMeshes();

    const { frontMap, frontMask, backMap, backMask, format, inkSpec, edgeRgb } = composed;
    const [pmw, pmh] = format.paperMm;
    const maxMm = Math.max(pmw, pmh);
    const scale = 1.65 / maxMm;
    cardWorldW = pmw * scale;
    cardWorldH = pmh * scale;
    const cornerR = format.cornerRadiusMm * scale;
    const thick = Math.max(0.004, format.thicknessMm * scale);

    const pts = buildRoundedRectPoints(cardWorldW, cardWorldH, cornerR, 8);
    const frontGeom = createFaceGeometry(pts, cardWorldW, cardWorldH);
    const backGeom = createFaceGeometry(pts, cardWorldW, cardWorldH);
    const rimGeom = createRimGeometry(pts, thick);

    const fMapTex = makeCanvasTexture(frontMap, true);
    const fMaskTex = makeCanvasTexture(frontMask, false);
    const bMapTex = makeCanvasTexture(backMap, true);
    const bMaskTex = makeCanvasTexture(backMask, false);
    activeTextures.push(fMapTex, fMaskTex, bMapTex, bMaskTex);

    const foilTint = new THREE.Vector3(inkSpec.tint[0], inkSpec.tint[1], inkSpec.tint[2]);
    const holoVal = inkSpec.holo ? 1 : 0;
    const texel = new THREE.Vector2(1 / composed.width, 1 / composed.height);

    const frontMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: fMapTex },
        uMask: { value: fMaskTex },
        uTexel: { value: texel },
        uLight: { value: new THREE.Vector3(state.lightX, state.lightY, 1.0) },
        uFoilTint: { value: foilTint },
        uHolo: { value: holoVal },
        uDevelop: { value: state.develop },
        uTime: { value: 0 },
      },
      vertexShader: CARD_VERT,
      fragmentShader: CARD_FRAG,
    });

    const backMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: bMapTex },
        uMask: { value: bMaskTex },
        uTexel: { value: texel },
        uLight: { value: new THREE.Vector3(state.lightX, state.lightY, 1.0) },
        uFoilTint: { value: foilTint },
        uHolo: { value: holoVal },
        uDevelop: { value: 1.0 },
        uTime: { value: 0 },
      },
      vertexShader: CARD_VERT,
      fragmentShader: CARD_FRAG,
    });

    const rimColor = new THREE.Vector3(
      (edgeRgb[0] * 0.92) / 255,
      (edgeRgb[1] * 0.92) / 255,
      (edgeRgb[2] * 0.92) / 255
    );
    const rimMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: rimColor },
        uLight: { value: new THREE.Vector3(state.lightX, state.lightY, 1.0) },
      },
      vertexShader: RIM_VERT,
      fragmentShader: RIM_FRAG,
    });

    frontMesh = new THREE.Mesh(frontGeom, frontMat);
    frontMesh.position.z = thick * 0.5;
    backMesh = new THREE.Mesh(backGeom, backMat);
    backMesh.position.z = -thick * 0.5;
    backMesh.rotation.y = Math.PI;
    rimMesh = new THREE.Mesh(rimGeom, rimMat);

    cardGroup.add(frontMesh, backMesh, rimMesh);
    activeGeometries.push(frontGeom, backGeom, rimGeom);
    activeMaterials.push(frontMat, backMat, rimMat);

    const pad = 0.24 * 2.6;
    shadowMesh.scale.set(cardWorldW + pad, cardWorldH + pad, 1);
    shadowMat.uniforms.uHalfSize.value.set(cardWorldW * 0.5, cardWorldH * 0.5);
    shadowMat.uniforms.uRadius.value = cornerR;

    if (replayDevelop && !reducedMotion) {
      state.develop = 0;
      state.ejectAge = 0;
      if (!keepOrientation) {
        state.side = 'front';
        state.targetRy = 0;
        callbacks.onSide?.('front');
      }
      callbacks.onDevelop?.(0);
    }

    updateCameraFit();
    if (!state.readyFired) {
      state.readyFired = true;
      callbacks.onReady?.();
    }
  }

  function setSide(nextSide) {
    const s = nextSide === 'back' ? 'back' : 'front';
    state.side = s;
    state.targetRy = s === 'back' ? Math.PI : 0;
    callbacks.onSide?.(s);
  }

  function flip() {
    setSide(state.side === 'back' ? 'front' : 'back');
  }

  function replayDevelop() {
    if (reducedMotion) {
      state.develop = 1;
      callbacks.onDevelop?.(1);
      return;
    }
    state.develop = 0;
    state.ejectAge = 0;
    setSide('front');
    callbacks.onDevelop?.(0);
  }

  function resetView() {
    state.targetRx = 0;
    setSide('front');
  }

  // Pointer & touch interactions
  function updatePointerCoords(e) {
    const rect = canvas.getBoundingClientRect();
    state.pointerNx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    state.pointerNy = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    state.pointerOver = true;
  }

  function onPointerDown(e) {
    if (e.button > 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    state.dragging = true;
    state.dragMoved = false;
    state.dragStartX = state.dragLastX = e.clientX;
    state.dragStartY = state.dragLastY = e.clientY;
    state.dragStartRy = state.ry;
    canvas.dataset.grabbing = '';
    updatePointerCoords(e);
  }

  function onPointerMove(e) {
    updatePointerCoords(e);
    if (!state.dragging) return;
    const dx = e.clientX - state.dragLastX;
    const dy = e.clientY - state.dragLastY;
    const dist = Math.hypot(e.clientX - state.dragStartX, e.clientY - state.dragStartY);
    if (dist > 6) state.dragMoved = true;

    state.targetRy += dx * 0.011;
    state.targetRx = clamp(state.targetRx + dy * 0.007, -0.58, 0.58);

    // "Shake to develop faster" delight while still developing
    const speed = Math.hypot(dx, dy);
    if (state.develop < 1 && speed > 4) {
      state.develop = Math.min(1, state.develop + speed * 0.0014);
    }

    state.dragLastX = e.clientX;
    state.dragLastY = e.clientY;
  }

  function onPointerUp(e) {
    if (!state.dragging) return;
    state.dragging = false;
    delete canvas.dataset.grabbing;
    canvas.releasePointerCapture?.(e.pointerId);

    if (!state.dragMoved) {
      // Quick tap flips the Polaroid to inspect front/back
      flip();
      return;
    }

    // Snap cleanly to nearest face based on current Y rotation
    const norm = ((state.targetRy % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const toBack = norm > Math.PI * 0.42 && norm < Math.PI * 1.58;
    const baseTurns = Math.round((state.targetRy - (toBack ? Math.PI : 0)) / (Math.PI * 2));
    const snappedRy = baseTurns * Math.PI * 2 + (toBack ? Math.PI : 0);
    state.targetRy = snappedRy;
    state.targetRx = 0;
    const nextSide = toBack ? 'back' : 'front';
    if (nextSide !== state.side) {
      state.side = nextSide;
      callbacks.onSide?.(nextSide);
    }
  }

  function onPointerLeave() {
    state.pointerOver = false;
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  // Optional mobile gyroscope tilt-lighting
  function onDeviceOrientation(e) {
    if (!state.gyroOn || e.beta == null || e.gamma == null) return;
    if (state.gyroBaseBeta === null) {
      state.gyroBaseBeta = e.beta;
      state.gyroBaseGamma = e.gamma;
    }
    const dGamma = clamp((e.gamma - state.gyroBaseGamma) / 35, -1, 1);
    const dBeta = clamp((e.beta - state.gyroBaseBeta) / 35, -1, 1);
    state.gyroRy = dGamma * 0.22;
    state.gyroRx = dBeta * 0.16;

    // Gentle shake acceleration for developing
    if (state.develop < 1 && (Math.abs(dGamma) > 0.35 || Math.abs(dBeta) > 0.35)) {
      state.develop = Math.min(1, state.develop + 0.006);
    }
  }

  async function enableGyro() {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    state.gyroOn = true;
    state.gyroBaseBeta = null;
    state.gyroBaseGamma = null;
    window.addEventListener('deviceorientation', onDeviceOrientation);
    return true;
  }

  function disableGyro() {
    state.gyroOn = false;
    state.gyroRx = 0;
    state.gyroRy = 0;
    window.removeEventListener('deviceorientation', onDeviceOrientation);
  }

  const ro = new ResizeObserver(() => updateCameraFit());
  ro.observe(canvas);

  let lastTs = performance.now();
  let lastDevReport = -1;
  let rafId = 0;

  function tick(now) {
    if (state.disposed) return;
    const dt = Math.min(0.05, (now - lastTs) * 0.001);
    lastTs = now;
    const t = now * 0.001;

    // Advance chemical developing
    if (state.develop < 1) {
      state.develop = Math.min(1, state.develop + dt / DEVELOP_DURATION);
      if (Math.abs(state.develop - lastDevReport) > 0.02 || state.develop === 1) {
        lastDevReport = state.develop;
        callbacks.onDevelop?.(state.develop);
      }
    } else if (lastDevReport < 1) {
      lastDevReport = 1;
      callbacks.onDevelop?.(1);
    }

    // Ejection slide-in
    let ejectY = 0;
    let ejectRx = 0;
    if (state.ejectAge < EJECT_DURATION) {
      state.ejectAge = Math.min(EJECT_DURATION, state.ejectAge + dt);
      const q = easeOutCubic(state.ejectAge / EJECT_DURATION);
      ejectY = (1 - q) * 1.1;
      ejectRx = (1 - q) * -0.22;
    }

    // Idle float & pointer/gyro tilt
    const idleAmp = reducedMotion || state.dragging ? 0 : 1;
    const floatY = Math.sin(t * 1.25) * 0.018 * idleAmp;
    const idleRx = Math.sin(t * 0.8) * 0.035 * idleAmp;
    const idleRy = Math.sin(t * 0.95) * 0.075 * idleAmp;

    const hoverRx = !state.dragging && state.pointerOver ? -state.pointerNy * 0.14 : 0;
    const hoverRy = !state.dragging && state.pointerOver ? state.pointerNx * 0.18 : 0;

    const goalRx = state.targetRx + idleRx + hoverRx + state.gyroRx + ejectRx;
    const goalRy = state.targetRy + idleRy + hoverRy + state.gyroRy;

    const spring = state.dragging ? 0.35 : 0.14;
    state.rx = lerp(state.rx, goalRx, spring);
    state.ry = lerp(state.ry, goalRy, spring);

    cardGroup.position.set(0, floatY + ejectY, 0);
    cardGroup.rotation.set(state.rx, state.ry, 0);

    // Interactive specular lamp follows pointer or gyro
    const goalLx = state.gyroOn
      ? -0.35 + state.gyroRy * 4.5
      : state.pointerOver
        ? state.pointerNx * 1.15
        : -0.35 + Math.sin(t * 0.7) * 0.35;
    const goalLy = state.gyroOn
      ? 0.45 - state.gyroRx * 4.5
      : state.pointerOver
        ? state.pointerNy * 1.05 + 0.15
        : 0.48 + Math.cos(t * 0.55) * 0.22;
    state.lightX = lerp(state.lightX, goalLx, 0.12);
    state.lightY = lerp(state.lightY, goalLy, 0.12);

    if (frontMesh) {
      frontMesh.material.uniforms.uLight.value.set(state.lightX, state.lightY, 1.05);
      frontMesh.material.uniforms.uDevelop.value = state.develop;
      frontMesh.material.uniforms.uTime.value = t;
    }
    if (backMesh) {
      backMesh.material.uniforms.uLight.value.set(state.lightX, state.lightY, 1.05);
      backMesh.material.uniforms.uTime.value = t;
    }
    if (rimMesh) {
      rimMesh.material.uniforms.uLight.value.set(state.lightX, state.lightY, 1.05);
    }

    // Shadow reacts subtly to flip compression & elevation
    const cosY = Math.abs(Math.cos(state.ry));
    shadowMesh.scale.x = (cardWorldW + 0.24 * 2.6) * (0.28 + 0.72 * cosY);
    shadowMesh.position.set(0.05 - state.lightX * 0.04, -0.06 + floatY * 0.4 + ejectY * 0.35, -0.62);
    shadowMat.uniforms.uStrength.value = 0.21 * (1 - clamp(ejectY * 0.6, 0, 0.7));

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    setCard,
    flip,
    setSide,
    replayDevelop,
    resetView,
    enableGyro,
    disableGyro,
    isGyroSupported: () => typeof DeviceOrientationEvent !== 'undefined',
    getSide: () => state.side,
    dispose() {
      state.disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      disableGyro();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearMeshes();
      shadowMesh.geometry.dispose();
      shadowMat.dispose();
      renderer.dispose();
    },
  };
}
