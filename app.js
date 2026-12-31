/** 投影測試頁的畫面操作、全螢幕、防休眠與動態量測。 */
// 從 patterns.js 讀取測試資料，控制 index.html 的首頁和測試舞台。
import {
  PATTERNS,
  BRAND_COLORS,
  BASIC_COLORS,
  TEXT_SAMPLE,
  TEXT_PERCENTS,
  stepPatternIndex,
  mapKeyToAction,
  directionFromTap,
  calcActualResolution,
  formatAspectRatio,
  calcBoundsMetrics,
  buildGrayscaleSteps,
  calcTextSizes,
  calcPingPongPosition,
  calcFps,
} from "./patterns.js";

const HEADING_FONT = '"Sarasa Mono TC", "Microsoft JhengHei", sans-serif';
const BODY_FONT = '"GenSekiGothic TW", "Microsoft JhengHei", sans-serif';
const IDLE_CURSOR_MS = 3000;
const MOTION_CYCLE_MS = 4000;
const FPS_WINDOW_MS = 1000;
const SNACK_HUD = {
  title: "隱藏畫面 乖乖",
  hint: "保佑投影機順利，記得擺綠色的，不可以偷吃。",
};

const $ = (id) => document.getElementById(id);

const els = {
  landingShell: $("landing-shell"),
  startBtn: $("start-btn"),
  screenReadout: $("screen-readout"),
  patternCards: $("pattern-cards"),
  boundsThumbCanvas: null,
  stage: $("stage"),
  views: {
    bounds: $("view-bounds"),
    colors: $("view-colors"),
    grayscale: $("view-grayscale"),
    text: $("view-text"),
    motion: $("view-motion"),
    snack: $("view-snack"),
  },
  boundsCanvas: $("bounds-canvas"),
  colorsBrand: $("colors-brand"),
  colorsBasic: $("colors-basic"),
  textRows: $("text-rows"),
  motionBar: $("motion-bar"),
  motionBall: $("motion-ball"),
  fpsReadout: $("fps-readout"),
  motionToggle: $("motion-toggle"),
  motionNote: $("motion-note"),
  hud: $("hud"),
  hudTitle: $("hud-title"),
  hudHint: $("hud-hint"),
  btnPrev: $("btn-prev"),
  btnNext: $("btn-next"),
  btnFullscreen: $("btn-fullscreen"),
  btnHideHud: $("btn-hide-hud"),
  btnExit: $("btn-exit"),
};

const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");

const state = {
  active: false,
  index: 0,
  snack: false,
  hudHidden: false,
  boundsDrawId: 0,
  idleTimer: null,
  wakeLock: null,
  lastSwipeAt: 0,
  pressTimer: null,
  keepTesting: false,
  touchStart: null,
};

const motion = {
  running: false,
  rafId: null,
  elapsedMs: 0,
  lastFrameAt: 0,
  timestamps: [],
  userInteracted: false,
};

/** 用與實測畫面相同的計算資料繪製邊界縮圖，確保預覽與全螢幕一致。 */
function renderBoundsThumb(canvas) {
  if (!canvas) return;
  const w = 640;
  const h = 360;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const m = calcBoundsMetrics(w, h);

  ctx.fillStyle = "#111111";
  ctx.fillRect(0, 0, w, h);

  // 方格線
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = m.cx; x <= w; x += m.gridStep) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, h);
  }
  for (let x = m.cx - m.gridStep; x >= 0; x -= m.gridStep) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, h);
  }
  for (let y = m.cy; y <= h; y += m.gridStep) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(w, Math.round(y) + 0.5);
  }
  for (let y = m.cy - m.gridStep; y >= 0; y -= m.gridStep) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(w, Math.round(y) + 0.5);
  }
  ctx.stroke();

  // 中心十字
  ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, m.cy);
  ctx.lineTo(w, m.cy);
  ctx.moveTo(m.cx, 0);
  ctx.lineTo(m.cx, h);
  ctx.stroke();

  // 2.5% 與 5% 虛線安全框
  ctx.save();
  ctx.setLineDash([12, 8]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#40C2C2";
  ctx.strokeRect(m.safe25.x, m.safe25.y, m.safe25.w, m.safe25.h);
  ctx.strokeStyle = "#FF8CC2";
  ctx.strokeRect(m.safe5.x, m.safe5.y, m.safe5.w, m.safe5.h);
  ctx.restore();

  // 外圈白線
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  // 四角 L 形標記
  const thick = 6;
  const inset = 4;
  const len = m.cornerLength + 10;
  ctx.fillStyle = "#E35097";
  ctx.fillRect(inset, inset, len, thick);
  ctx.fillRect(inset, inset, thick, len);
  ctx.fillRect(w - inset - len, inset, len, thick);
  ctx.fillRect(w - inset - thick, inset, thick, len);
  ctx.fillRect(inset, h - inset - thick, len, thick);
  ctx.fillRect(inset, h - inset - len, thick, len);
  ctx.fillRect(w - inset - len, h - inset - thick, len, thick);
  ctx.fillRect(w - inset - thick, h - inset - len, thick, len);

  // 中央正圓
  ctx.strokeStyle = "#40C2C2";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(m.cx, m.cy, m.circleRadius, 0, Math.PI * 2);
  ctx.stroke();

  // 中央讀數小牌
  const res = calcActualResolution(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  const ratio = formatAspectRatio(res.width, res.height);
  const cardW = 196;
  const cardH = 84;
  ctx.fillStyle = "rgba(17, 17, 17, 0.92)";
  ctx.beginPath();
  // 展場電腦的瀏覽器可能較舊，沒有圓角矩形時改畫直角，首頁才不會整個壞掉。
  if (ctx.roundRect) ctx.roundRect(m.cx - cardW / 2, m.cy - cardH / 2, cardW, cardH, 12);
  else ctx.rect(m.cx - cardW / 2, m.cy - cardH / 2, cardW, cardH);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 24px ${HEADING_FONT}`;
  ctx.fillText(`${res.width}×${res.height}`, m.cx, m.cy - 13);
  ctx.fillStyle = "#40C2C2";
  ctx.font = `700 18px ${BODY_FONT}`;
  ctx.fillText(ratio, m.cx, m.cy + 18);
}

/** 依照各張測試圖的真實資料建立對應縮圖，避免使用抽象圖示。 */
function createPatternThumb(patternId) {
  const wrap = document.createElement("div");
  wrap.className = `pattern-thumb thumb-${patternId}`;
  wrap.setAttribute("aria-hidden", "true");

  if (patternId === "bounds") {
    const canvas = document.createElement("canvas");
    canvas.className = "thumb-bounds-canvas";
    els.boundsThumbCanvas = canvas;
    renderBoundsThumb(canvas);
    wrap.append(canvas);
    return wrap;
  }

  if (patternId === "colors") {
    const makeRow = (list, className) => {
      const row = document.createElement("div");
      row.className = `thumb-color-row ${className}`;
      for (const item of list) {
        const cell = document.createElement("span");
        cell.className = "thumb-swatch";
        cell.style.background = item.hex;
        cell.style.color = item.textColor;
        cell.textContent = item.name;
        row.append(cell);
      }
      return row;
    };
    wrap.append(
      makeRow(BRAND_COLORS, "is-brand"),
      makeRow(BASIC_COLORS, "is-basic"),
    );
    return wrap;
  }

  if (patternId === "grayscale") {
    for (const step of buildGrayscaleSteps()) {
      const bar = document.createElement("span");
      bar.className = "thumb-gray-bar";
      bar.style.background = step.hex;
      bar.style.color = step.textColor;
      if (step.tag) {
        const pip = document.createElement("span");
        pip.className = "thumb-gray-pip";
        bar.append(pip);
      }
      wrap.append(bar);
    }
    return wrap;
  }

  if (patternId === "text") {
    const rows = document.createElement("div");
    rows.className = "thumb-text-rows";
    for (const percent of TEXT_PERCENTS) {
      const row = document.createElement("div");
      row.className = "thumb-text-row";

      const pct = document.createElement("span");
      pct.className = "thumb-text-pct";
      pct.textContent = `${percent}%`;

      const sample = document.createElement("span");
      sample.className = "thumb-text-sample";
      sample.style.setProperty("--pct", String(percent));
      sample.textContent = TEXT_SAMPLE;

      row.append(pct, sample);
      rows.append(row);
    }
    wrap.append(rows);
    return wrap;
  }

  if (patternId === "motion") {
    const barPos = calcPingPongPosition(MOTION_CYCLE_MS / 8, 100, MOTION_CYCLE_MS);
    const ballPos = 100 - barPos;

    const bar = document.createElement("span");
    bar.className = "thumb-motion-bar";
    bar.style.left = `${barPos}%`;

    const ball = document.createElement("span");
    ball.className = "thumb-motion-ball";
    ball.style.left = `${ballPos}%`;

    // 縮圖的 60 FPS 只是示意，進入動態測試後才會量測。
    const badge = document.createElement("span");
    badge.className = "thumb-motion-fps";
    badge.textContent = "60 FPS";

    wrap.append(bar, ball, badge);
    return wrap;
  }

  return wrap;
}

function updateScreenReadout() {
  if (!els.screenReadout) return;
  const res = calcActualResolution(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  const ratio = formatAspectRatio(res.width, res.height);
  els.screenReadout.textContent = `目前視窗 ${res.width} × ${res.height}（${ratio}）`;
}

function buildLandingCards() {
  const fragment = document.createDocumentFragment();
  PATTERNS.forEach((pattern, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pattern-card";

    const thumb = createPatternThumb(pattern.id);

    const body = document.createElement("div");
    body.className = "pattern-body";

    const head = document.createElement("div");
    head.className = "pattern-head";

    const num = document.createElement("span");
    num.className = "pattern-num";
    num.textContent = String(index + 1).padStart(2, "0");

    const name = document.createElement("span");
    name.className = "pattern-name";
    name.textContent = pattern.name;

    // 用 2px 線條行內箭頭提示可點擊直接進入該測試圖。
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    arrow.setAttribute("class", "pattern-go");
    arrow.setAttribute("viewBox", "0 0 20 20");
    arrow.setAttribute("width", "18");
    arrow.setAttribute("height", "18");
    arrow.setAttribute("fill", "none");
    arrow.setAttribute("stroke", "currentColor");
    arrow.setAttribute("stroke-width", "2");
    arrow.setAttribute("stroke-linecap", "round");
    arrow.setAttribute("stroke-linejoin", "round");
    arrow.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M4 10h12M11 5l5 5-5 5");
    arrow.append(path);

    head.append(num, name, arrow);

    const hint = document.createElement("span");
    hint.className = "pattern-hint";
    hint.textContent = pattern.hint;

    body.append(head, hint);
    button.append(thumb, body);
    button.addEventListener("click", () => enterTest(index));
    fragment.append(button);
  });
  els.patternCards.append(fragment);
}

function buildColorSwatches() {
  const fillGroup = (container, swatches) => {
    const fragment = document.createDocumentFragment();
    for (const item of swatches) {
      const cell = document.createElement("div");
      cell.className = "swatch";
      cell.style.background = item.hex;
      cell.style.color = item.textColor;

      const name = document.createElement("span");
      name.className = "swatch-name";
      name.textContent = item.name;

      const hex = document.createElement("span");
      hex.className = "swatch-hex";
      hex.textContent = item.hex;

      cell.append(name, hex);
      fragment.append(cell);
    }
    container.append(fragment);
  };
  fillGroup(els.colorsBrand, BRAND_COLORS);
  fillGroup(els.colorsBasic, BASIC_COLORS);
}

function buildGrayscaleBars() {
  const fragment = document.createDocumentFragment();
  for (const step of buildGrayscaleSteps()) {
    const bar = document.createElement("div");
    bar.className = "gray-bar";
    bar.style.background = step.hex;
    bar.style.color = step.textColor;

    const pct = document.createElement("span");
    pct.className = "gray-pct";
    pct.textContent = `${step.percent}%`;

    const hex = document.createElement("span");
    hex.className = "gray-hex";
    hex.textContent = step.hex;

    bar.append(pct, hex);
    if (step.tag) {
      const tag = document.createElement("span");
      tag.className = "gray-tag";
      tag.textContent = step.tag;
      bar.append(tag);
    }
    fragment.append(bar);
  }
  els.views.grayscale.append(fragment);
}

function renderTextPattern() {
  const height = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  const sizes = calcTextSizes(height, dpr);
  const fragment = document.createDocumentFragment();

  for (const item of sizes) {
    const row = document.createElement("div");
    row.className = "text-row";

    const meta = document.createElement("div");
    meta.className = "text-meta";

    const pct = document.createElement("span");
    pct.className = "text-pct";
    pct.textContent = `${item.percent}%`;

    const px = document.createElement("span");
    px.className = "text-px";
    px.textContent = dpr === 1 ? `${item.cssPx} px` : `${item.cssPx} px (${item.physicalPx})`;

    meta.append(pct, px);

    const sample = document.createElement("p");
    sample.className = "text-sample";
    sample.style.fontSize = `${item.fontPx}px`;
    sample.textContent = TEXT_SAMPLE;

    row.append(meta, sample);
    fragment.append(row);
  }

  els.textRows.replaceChildren(fragment);
}

async function ensureCanvasFonts(headingChars, bodyChars) {
  if (!document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`700 32px ${HEADING_FONT}`, headingChars),
      document.fonts.load(`400 18px ${BODY_FONT}`, bodyChars),
      document.fonts.load(`700 18px ${BODY_FONT}`, bodyChars),
    ]);
  } catch {
    // 字體載入失敗時退回系統字體，不阻斷測試圖顯示。
  }
}

function drawLabelBadge(ctx, text, x, y, align, color, fontSize) {
  ctx.save();
  ctx.font = `700 ${fontSize}px ${HEADING_FONT}`;
  const metrics = ctx.measureText(text);
  const padX = 8;
  const padY = 4;
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + padY * 2;
  const boxX = align === "right" ? x - boxW : x;
  const boxY = y - boxH / 2;

  ctx.fillStyle = "#111111";
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, boxX + padX, y + 0.5);
  ctx.restore();
}

async function renderBoundsPattern() {
  const drawId = ++state.boundsDrawId;
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  const res = calcActualResolution(cssW, cssH, dpr);
  const ratio = formatAspectRatio(res.width, res.height);
  const m = calcBoundsMetrics(cssW, cssH);

  const resLine = `${res.width} × ${res.height}`;
  const ratioLine = `長寬比 ${ratio}`;
  const dprText = Number.isInteger(res.dpr) ? String(res.dpr) : res.dpr.toFixed(2);
  const cssLine = `CSS ${res.cssWidth}×${res.cssHeight} × ${dprText}`;
  const circleHint = "正圓變橢圓＝比例不對";

  // 畫布寫字前先觸發對應字集下載，避免初次繪製掉回預設字體。
  await ensureCanvasFonts(
    `${resLine}${m.safe25.label}${m.safe5.label}`,
    `${ratioLine}${cssLine}${circleHint}`,
  );
  // 等字型時視窗可能又變了。只讓最後一次要求的重畫繼續。
  if (drawId !== state.boundsDrawId || !state.active) return;

  const canvas = els.boundsCanvas;
  canvas.width = Math.max(1, res.width);
  canvas.height = Math.max(1, res.height);
  const ctx = canvas.getContext("2d");
  // 畫布用實體像素配置，縮放座標後就能用 CSS 像素畫格線和文字。
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 深底讓投影切邊與外框線更容易辨識。
  ctx.fillStyle = "#111111";
  ctx.fillRect(0, 0, cssW, cssH);

  // 以畫面中心對齊的正方形格線，方便觀察各處變形。
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = m.cx; x <= cssW; x += m.gridStep) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, cssH);
  }
  for (let x = m.cx - m.gridStep; x >= 0; x -= m.gridStep) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, cssH);
  }
  for (let y = m.cy; y <= cssH; y += m.gridStep) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(cssW, Math.round(y) + 0.5);
  }
  for (let y = m.cy - m.gridStep; y >= 0; y -= m.gridStep) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(cssW, Math.round(y) + 0.5);
  }
  ctx.stroke();

  // 中心十字。
  ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(m.cy) + 0.5);
  ctx.lineTo(cssW, Math.round(m.cy) + 0.5);
  ctx.moveTo(Math.round(m.cx) + 0.5, 0);
  ctx.lineTo(Math.round(m.cx) + 0.5, cssH);
  ctx.stroke();

  // 2.5% 與 5% 虛線安全框。
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 1.5;

  ctx.strokeStyle = "#40C2C2";
  ctx.strokeRect(m.safe25.x, m.safe25.y, m.safe25.w, m.safe25.h);

  ctx.strokeStyle = "#FF8CC2";
  ctx.strokeRect(m.safe5.x, m.safe5.y, m.safe5.w, m.safe5.h);
  ctx.restore();

  const labelFontSize = Math.max(11, Math.min(16, Math.round(Math.min(cssW, cssH) * 0.02)));
  const safeLeftX = Math.max(m.safe25.x + m.cornerLength + 8, m.safe5.x + 10);
  const safeRightX = Math.min(cssW - m.safe25.x - m.cornerLength - 8, m.safe5.x + m.safe5.w - 10);
  drawLabelBadge(ctx, m.safe25.label, safeLeftX, m.safe25.y, "left", "#40C2C2", labelFontSize);
  drawLabelBadge(ctx, m.safe5.label, safeRightX, m.safe5.y, "right", "#FF8CC2", labelFontSize);

  // 最外圈用實體像素畫 1 px，Windows 有縮放比例時才能準確看出切邊。
  ctx.save();
  ctx.resetTransform();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, 1);
  ctx.fillRect(0, canvas.height - 1, canvas.width, 1);
  ctx.fillRect(0, 0, 1, canvas.height);
  ctx.fillRect(canvas.width - 1, 0, 1, canvas.height);
  ctx.restore();

  // 四角 L 形標記，略退 2 px 以免蓋住最外圈 1 px 白線。
  const shortSide = Math.min(cssW, cssH);
  const thick = Math.max(3, Math.min(6, Math.round(shortSide * 0.005)));
  const inset = 2;
  const len = m.cornerLength;
  ctx.fillStyle = "#E35097";
  // 左上
  ctx.fillRect(inset, inset, len, thick);
  ctx.fillRect(inset, inset, thick, len);
  // 右上
  ctx.fillRect(cssW - inset - len, inset, len, thick);
  ctx.fillRect(cssW - inset - thick, inset, thick, len);
  // 左下
  ctx.fillRect(inset, cssH - inset - thick, len, thick);
  ctx.fillRect(inset, cssH - inset - len, thick, len);
  // 右下
  ctx.fillRect(cssW - inset - len, cssH - inset - thick, len, thick);
  ctx.fillRect(cssW - inset - thick, cssH - inset - len, thick, len);

  // 正中央正圓。
  ctx.strokeStyle = "#40C2C2";
  ctx.lineWidth = Math.max(2, Math.min(4, Math.round(shortSide * 0.0035)));
  ctx.beginPath();
  ctx.arc(m.cx, m.cy, m.circleRadius, 0, Math.PI * 2);
  ctx.stroke();

  // 中央解析度與長寬比讀數卡片，字級隨正圓縮放避免小螢幕溢出。
  let titleSize = Math.max(15, Math.min(52, Math.round(shortSide * 0.048)));
  const maxCardInnerW = Math.min(m.circleRadius * 1.5, cssW * 0.78);
  ctx.font = `700 ${titleSize}px ${HEADING_FONT}`;
  while (titleSize > 13 && ctx.measureText(resLine).width > maxCardInnerW) {
    titleSize -= 1;
    ctx.font = `700 ${titleSize}px ${HEADING_FONT}`;
  }
  const subSize = Math.max(12, Math.min(26, Math.round(titleSize * 0.56)));
  const smallSize = Math.max(11, Math.min(18, Math.round(titleSize * 0.42)));

  ctx.font = `700 ${titleSize}px ${HEADING_FONT}`;
  const wTitle = ctx.measureText(resLine).width;
  ctx.font = `700 ${subSize}px ${BODY_FONT}`;
  const wRatio = ctx.measureText(ratioLine).width;
  ctx.font = `400 ${smallSize}px ${BODY_FONT}`;
  const wCss = ctx.measureText(cssLine).width;
  const wHint = ctx.measureText(circleHint).width;

  const padX = Math.max(14, Math.round(titleSize * 0.5));
  const padY = Math.max(12, Math.round(titleSize * 0.42));
  const lineGap = Math.max(5, Math.round(titleSize * 0.22));
  const cardW = Math.min(cssW - 24, Math.max(wTitle, wRatio, wCss, wHint) + padX * 2);
  const cardH = padY * 2 + titleSize + subSize + smallSize * 2 + lineGap * 3;
  const cardX = m.cx - cardW / 2;
  const cardY = m.cy - cardH / 2;

  ctx.fillStyle = "rgba(17, 17, 17, 0.9)";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cardX, cardY, cardW, cardH, 14);
  else ctx.rect(cardX, cardY, cardW, cardH);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let y = cardY + padY;

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 ${titleSize}px ${HEADING_FONT}`;
  ctx.fillText(resLine, m.cx, y);
  y += titleSize + lineGap;

  ctx.fillStyle = "#40C2C2";
  ctx.font = `700 ${subSize}px ${BODY_FONT}`;
  ctx.fillText(ratioLine, m.cx, y);
  y += subSize + lineGap;

  ctx.fillStyle = "#F6F8F7";
  ctx.font = `400 ${smallSize}px ${BODY_FONT}`;
  ctx.fillText(cssLine, m.cx, y);
  y += smallSize + lineGap;

  ctx.fillStyle = "#A7A9AA";
  ctx.fillText(circleHint, m.cx, y);

  canvas.setAttribute("aria-label", `邊界測試圖：${resLine}，${ratioLine}`);
}

// 直線和球從兩端出發。各自扣掉本身寬度，移到邊緣時才會完整留在畫面內。
function positionMotionElements() {
  const stageW = els.views.motion.clientWidth || window.innerWidth;
  const barW = els.motionBar.offsetWidth || 6;
  const ballW = els.motionBall.offsetWidth || 64;
  const barTravel = Math.max(0, stageW - barW);
  const ballTravel = Math.max(0, stageW - ballW);

  const barX = calcPingPongPosition(motion.elapsedMs, barTravel, MOTION_CYCLE_MS);
  const ballX = ballTravel - calcPingPongPosition(motion.elapsedMs, ballTravel, MOTION_CYCLE_MS);
  els.motionBar.style.transform = `translate3d(${barX}px, 0, 0)`;
  els.motionBall.style.transform = `translate3d(${ballX}px, 0, 0)`;
}

function updateMotionControls() {
  els.motionToggle.textContent = motion.running ? "暫停" : "播放";
  els.motionToggle.hidden = state.hudHidden && motion.running;
  const pausedByPreference = Boolean(reducedMotionQuery?.matches) && !motion.running && !motion.userInteracted;
  els.motionNote.hidden = !pausedByPreference;
  if (!motion.running) {
    els.fpsReadout.textContent = "-- FPS";
  }
}

// 用兩次更新的時間差算位移，畫格率不同時也能維持相同的移動速度。
function motionTick(now) {
  if (!motion.running) return;
  if (motion.lastFrameAt > 0) {
    motion.elapsedMs += now - motion.lastFrameAt;
  }
  motion.lastFrameAt = now;

  positionMotionElements();

  motion.timestamps.push(now);
  while (motion.timestamps.length > 2 && now - motion.timestamps[0] > FPS_WINDOW_MS) {
    motion.timestamps.shift();
  }
  const fps = calcFps(motion.timestamps);
  els.fpsReadout.textContent = fps === null ? "-- FPS" : `${fps} FPS`;

  motion.rafId = requestAnimationFrame(motionTick);
}

// 續播時保留位置，重新記錄時間，避免把暫停的時間算進位移和畫格率。
function startMotion() {
  if (motion.running) return;
  motion.running = true;
  motion.lastFrameAt = 0;
  motion.timestamps = [];
  updateMotionControls();
  motion.rafId = requestAnimationFrame(motionTick);
}

function stopMotion() {
  motion.running = false;
  if (motion.rafId !== null) {
    cancelAnimationFrame(motion.rafId);
    motion.rafId = null;
  }
  motion.timestamps = [];
  updateMotionControls();
}

function currentViewId() {
  return state.snack ? "snack" : PATTERNS[state.index].id;
}

// 在隱藏畫面按下一張到第 1 張、按上一張到第 5 張，不改動五張循環。
function stepFromCurrent(delta) {
  if (state.snack) {
    return delta > 0 ? 0 : PATTERNS.length - 1;
  }
  return stepPatternIndex(state.index, delta);
}

function syncMotionForActiveView() {
  const isMotion = state.active && currentViewId() === "motion";
  if (!isMotion) {
    stopMotion();
    return;
  }
  positionMotionElements();
  if (reducedMotionQuery?.matches && !motion.userInteracted) {
    stopMotion();
  } else {
    startMotion();
  }
}

function updateHud() {
  if (state.snack) {
    els.hudTitle.textContent = SNACK_HUD.title;
    els.hudHint.textContent = SNACK_HUD.hint;
  } else {
    const pattern = PATTERNS[state.index];
    els.hudTitle.textContent = `${state.index + 1} / ${PATTERNS.length} ${pattern.name}`;
    els.hudHint.textContent = pattern.hint;
  }
  els.hud.hidden = state.hudHidden;
  els.stage.classList.toggle("hud-hidden", state.hudHidden);
  els.btnFullscreen.textContent = fullscreenElement() ? "退出全螢幕" : "全螢幕";
  updateMotionControls();
}

// 先顯示選到的畫面，再量動態元件的寬度。隱藏時量到的寬度會是零。
function showPattern(index) {
  state.snack = false;
  state.index = stepPatternIndex(index, 0);
  const currentId = currentViewId();
  for (const [id, node] of Object.entries(els.views)) {
    node.hidden = id !== currentId;
  }
  if (currentId === "bounds") {
    renderBoundsPattern();
  } else if (currentId === "text") {
    renderTextPattern();
  }
  syncMotionForActiveView();
  updateHud();
}

// 顯示隱藏的乖乖畫面，停掉動態測試並讓待完成的邊界圖重畫失效。
function showSnack() {
  state.snack = true;
  state.boundsDrawId += 1;
  for (const [id, node] of Object.entries(els.views)) {
    node.hidden = id !== "snack";
  }
  syncMotionForActiveView();
  updateHud();
}

async function acquireWakeLock() {
  if (!state.active || !("wakeLock" in navigator)) return;
  if (state.wakeLock && !state.wakeLock.released) return;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (!state.active) return void lock.release(); // 等待期間使用者可能已離開。
    state.wakeLock = lock;
    state.wakeLock.addEventListener("release", () => {
      state.wakeLock = null;
    });
  } catch {
    // 不支援或被系統拒絕時略過，不影響測試。
  }
}

async function releaseWakeLock() {
  const lock = state.wakeLock;
  state.wakeLock = null;
  if (!lock) return;
  try {
    await lock.release();
  } catch {
    // 已釋放時略過。
  }
}

/** 舊版 Safari 只有 webkit 開頭的名稱。 */
function fullscreenElement() {
  return document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
}

async function requestFullscreenSafe() {
  const root = document.documentElement;
  const req = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (!req) return;
  try {
    await req.call(root);
  } catch {
    // 全螢幕被拒絕時維持在視窗內繼續測試。
  }
}

async function exitFullscreenSafe() {
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  if (!fullscreenElement() || !exit) return;
  try {
    await exit.call(document);
  } catch {
    // 略過退出全螢幕錯誤。
  }
}

async function toggleFullscreen() {
  if (fullscreenElement()) {
    state.keepTesting = true;
    await exitFullscreenSafe();
  } else {
    await requestFullscreenSafe();
  }
  updateHud();
}

function resetIdleCursor() {
  clearTimeout(state.idleTimer);
  els.stage.classList.remove("cursor-hidden");
  if (!state.active) return;
  state.idleTimer = setTimeout(() => {
    if (state.active) els.stage.classList.add("cursor-hidden");
  }, IDLE_CURSOR_MS);
}

// 記住從首頁哪裡進入測試，離開時把鍵盤焦點送回去。
let returnFocus = null;

function enterTest(startIndex = 0, { snack = false } = {}) {
  returnFocus = els.landingShell.contains(document.activeElement) ? document.activeElement : els.startBtn;
  state.active = true;
  state.hudHidden = false;
  motion.userInteracted = false;
  // 預設停在畫面 1/4 與 3/4 處，系統暫停動態時直線與圓仍清楚可見。
  motion.elapsedMs = MOTION_CYCLE_MS / 8;

  document.body.classList.add("testing");
  els.landingShell.hidden = true;
  els.stage.hidden = false;

  if (snack) showSnack();
  else showPattern(startIndex);
  els.stage.focus({ preventScroll: true });
  resetIdleCursor();
  requestFullscreenSafe();
  acquireWakeLock();
}

function exitTest() {
  if (!state.active) return;
  state.active = false;
  state.snack = false;
  clearTimeout(state.idleTimer);
  els.stage.classList.remove("cursor-hidden");
  stopMotion();
  releaseWakeLock();
  exitFullscreenSafe();

  els.stage.hidden = true;
  els.landingShell.hidden = false;
  document.body.classList.remove("testing");
  returnFocus.focus({ preventScroll: true });
}

function handleAction(action) {
  if (!action) return;
  switch (action.type) {
    case "next":
      showPattern(stepFromCurrent(1));
      break;
    case "prev":
      showPattern(stepFromCurrent(-1));
      break;
    case "goto":
      showPattern(action.index);
      break;
    case "snack":
      showSnack();
      break;
    case "fullscreen":
      toggleFullscreen();
      break;
    case "toggleHud":
      state.hudHidden = !state.hudHidden;
      updateHud();
      break;
    case "exit":
      exitTest();
      break;
  }
}

/** 滑鼠點按鈕後把焦點還給舞台，避免接著按空白鍵時誤觸剛按過的按鈕。 */
function bindStageButton(button, handler) {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    handler();
    if (event.detail > 0 && state.active) {
      els.stage.focus({ preventScroll: true });
    }
  });
}

function handleResize() {
  updateScreenReadout();
  if (!state.active) {
    renderBoundsThumb(els.boundsThumbCanvas);
    return;
  }
  const currentId = currentViewId();
  if (currentId === "bounds") {
    renderBoundsPattern();
  } else if (currentId === "text") {
    renderTextPattern();
  } else if (currentId === "motion") {
    positionMotionElements();
  }
}

buildLandingCards();
updateScreenReadout();
buildColorSwatches();
buildGrayscaleBars();

els.startBtn.addEventListener("click", () => enterTest(0));
bindStageButton(els.btnPrev, () => handleAction({ type: "prev" }));
bindStageButton(els.btnNext, () => handleAction({ type: "next" }));
bindStageButton(els.btnFullscreen, () => handleAction({ type: "fullscreen" }));
bindStageButton(els.btnHideHud, () => handleAction({ type: "toggleHud" }));
bindStageButton(els.btnExit, () => handleAction({ type: "exit" }));
bindStageButton(els.motionToggle, () => {
  motion.userInteracted = true;
  if (motion.running) stopMotion();
  else startMotion();
});

els.stage.addEventListener("click", (event) => {
  if (!state.active) return;
  // 滑動或長按後，瀏覽器可能再送一次點擊。短時間內忽略它，避免多換一頁。
  if (Date.now() - state.lastSwipeAt < 400) return;
  if (event.target instanceof Element && event.target.closest(".hud, .motion-panel, button, a")) {
    return;
  }
  const delta = directionFromTap(event.clientX, window.innerWidth);
  showPattern(stepFromCurrent(delta));
});

els.stage.addEventListener("touchstart", (event) => {
  resetIdleCursor();
  clearTimeout(state.pressTimer);
  state.touchStart = null;
  if (event.touches.length !== 1) return;
  const touch = event.touches[0];
  state.touchStart = { x: touch.clientX, y: touch.clientY };
  if (event.target.closest(".hud, button")) return;
  // 觸控裝置沒有 H 鍵，長按才能把提示列叫回來。
  state.pressTimer = setTimeout(() => {
    state.touchStart = null;
    state.longPressed = true;
    handleAction({ type: "toggleHud" });
  }, 600);
}, { passive: true });

for (const type of ["touchmove", "touchcancel"]) {
  els.stage.addEventListener(type, () => clearTimeout(state.pressTimer), { passive: true });
}

els.stage.addEventListener("touchend", (event) => {
  clearTimeout(state.pressTimer);
  if (state.longPressed) {
    state.longPressed = false;
    state.lastSwipeAt = Date.now(); // 放開手指時的點擊不換頁。
    return;
  }
  if (!state.active || !state.touchStart || event.changedTouches.length !== 1) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - state.touchStart.x;
  const dy = touch.clientY - state.touchStart.y;
  state.touchStart = null;
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    state.lastSwipeAt = Date.now();
    showPattern(stepFromCurrent(dx < 0 ? 1 : -1));
  }
}, { passive: true });

document.addEventListener("keydown", (event) => {
  if (!state.active) {
    // 首頁也能按 1–5 直接開始那一張，按 0 顯示隱藏的乖乖畫面。
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (/^[1-5]$/.test(event.key)) enterTest(Number(event.key) - 1);
      else if (event.key === "0") enterTest(0, { snack: true });
    }
    return;
  }
  resetIdleCursor();
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // 鍵盤使用者聚焦在按鈕上按空白鍵時，保留按鈕原本的點擊行為。
  if (event.key === " " && event.target instanceof Element && event.target.closest("button, a")) {
    return;
  }
  const action = mapKeyToAction(event.key);
  if (!action) return;
  event.preventDefault();
  if (event.repeat && ["fullscreen", "toggleHud", "snack"].includes(action.type)) return;
  handleAction(action);
});

for (const type of ["pointermove", "mousedown"]) {
  els.stage.addEventListener(type, resetIdleCursor, { passive: true });
}

// 兩種事件只聽一種，不然同一次切換會處理兩遍。
const fullscreenEvent = "onfullscreenchange" in document ? "fullscreenchange" : "webkitfullscreenchange";
document.addEventListener(fullscreenEvent, () => {
  if (!state.active) return;
  // 全螢幕時按 Esc 會被瀏覽器攔走，只收得到這個事件。按 F 退出時才留在測試畫面。
  if (!fullscreenElement() && !state.keepTesting) return exitTest();
  state.keepTesting = false;
  updateHud();
  handleResize();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.active) {
    acquireWakeLock();
  }
});

window.addEventListener("resize", handleResize);
