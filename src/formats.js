// Exact physical instant-film templates (in millimeters) and visual presets.

export const FORMATS = {
  'instax-mini': {
    id: 'instax-mini',
    label: 'instax mini',
    sizeText: '54 × 86 mm',
    windowText: '46 × 62 mm',
    paperMm: [54, 86],
    windowMm: [46, 62],
    marginsMm: { left: 4, right: 4, top: 6, bottom: 18 },
    cornerRadiusMm: 2.6,
    windowRadiusMm: 0.6,
    thicknessMm: 0.42,
    brand: 'instax',
    defaultBack: 'light',
    specCode: 'FUJIFILM INSTAX MINI · 54×86mm',
  },
  'instax-square': {
    id: 'instax-square',
    label: 'instax SQUARE',
    sizeText: '72 × 86 mm',
    windowText: '62 × 62 mm',
    paperMm: [72, 86],
    windowMm: [62, 62],
    marginsMm: { left: 5, right: 5, top: 7, bottom: 17 },
    cornerRadiusMm: 2.6,
    windowRadiusMm: 0.6,
    thicknessMm: 0.42,
    brand: 'instax',
    defaultBack: 'light',
    specCode: 'FUJIFILM INSTAX SQUARE · 72×86mm',
  },
  'instax-wide': {
    id: 'instax-wide',
    label: 'instax WIDE',
    sizeText: '108 × 86 mm',
    windowText: '99 × 62 mm',
    paperMm: [108, 86],
    windowMm: [99, 62],
    marginsMm: { left: 4.5, right: 4.5, top: 7, bottom: 17 },
    cornerRadiusMm: 2.6,
    windowRadiusMm: 0.6,
    thicknessMm: 0.42,
    brand: 'instax',
    defaultBack: 'light',
    specCode: 'FUJIFILM INSTAX WIDE · 108×86mm',
  },
  'polaroid-600': {
    id: 'polaroid-600',
    label: 'Polaroid 600',
    sizeText: '88 × 107 mm',
    windowText: '79 × 79 mm',
    paperMm: [88, 107],
    windowMm: [79, 79],
    marginsMm: { left: 4.5, right: 4.5, top: 6, bottom: 22 },
    cornerRadiusMm: 1.6,
    windowRadiusMm: 0.5,
    thicknessMm: 0.42,
    brand: 'polaroid',
    defaultBack: 'dark',
    specCode: 'POLAROID 600 / i-TYPE · 88×107mm',
  },
};

export const FORMAT_ORDER = ['polaroid-600', 'instax-mini', 'instax-square', 'instax-wide'];

export const FRAMES = {
  classic: { id: 'classic', label: '经典白', rgb: [248, 247, 243], ink: '#232127' },
  cream: { id: 'cream', label: '复古暖白', rgb: [242, 234, 219], ink: '#2d251e' },
  black: { id: 'black', label: '磨砂黑', rgb: [28, 29, 34], ink: '#ecebe6' },
  blush: { id: 'blush', label: '樱花粉', rgb: [240, 215, 216], ink: '#3a262a' },
  sage: { id: 'sage', label: '鼠尾草绿', rgb: [209, 219, 204], ink: '#232e25' },
  sky: { id: 'sky', label: '雾霾蓝', rgb: [208, 220, 234], ink: '#202b38' },
};

export const FILTERS = {
  none: { id: 'none', label: '原图' },
  instax: { id: 'instax', label: '富士清新' },
  polaroid: { id: 'polaroid', label: '宝丽来暖调' },
  bw: { id: 'bw', label: '黑白胶片' },
  leak: { id: 'leak', label: '柔和漏光' },
};

export const INKS = {
  marker: { id: 'marker', label: '马克笔', foil: false, holo: false, ink: null, tint: [0.9, 0.9, 0.9] },
  silver: { id: 'silver', label: '烫银', foil: true, holo: false, ink: [204, 208, 216], tint: [0.90, 0.93, 1.0] },
  gold: { id: 'gold', label: '烫金', foil: true, holo: false, ink: [216, 174, 96], tint: [1.0, 0.75, 0.34] },
  holo: { id: 'holo', label: '全息镭射', foil: true, holo: true, ink: [206, 212, 224], tint: [0.92, 0.95, 1.0] },
};

export const BACK_STYLES = {
  auto: { id: 'auto', label: '默认背面' },
  light: { id: 'light', label: '浅白手写背' },
  dark: { id: 'dark', label: '经典黑背' },
};

export const DEFAULT_STATE = {
  format: 'polaroid-600',
  frame: 'classic',
  filter: 'polaroid',
  ink: 'marker',
  backStyle: 'auto',
  cropX: 0,
  cropY: 0,
  zoom: 1,
  caption: 'Golden Hour · Coast',
  showDate: true,
  dateStamp: "'26 12 08",
  backNote: '愿每一次快门，\n都留住当下最温柔的光。\n\n— Polaroid 3D',
  backMeta: 'SUNSET COAST · 2026',
};
