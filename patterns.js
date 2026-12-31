/** 投影測試頁的純函式與測試圖設定，不碰 DOM 方便用 node:test 驗證。 */

// app.js 用陣列順序決定縮圖和快捷鍵。每個 id 都要對應到 els.views 裡的畫面。
export const PATTERNS = [
  { id: "bounds", name: "邊界", hint: "確認四邊實線與四角標記沒被切掉，中央正圓沒有變橢圓。" },
  { id: "colors", name: "顏色", hint: "確認展覽六色與紅綠藍黑白沒有明顯偏色或糊成一團。" },
  { id: "grayscale", name: "灰階", hint: "確認最暗兩階與最亮兩階分得出來，分不出來就調亮度／對比。" },
  { id: "text", name: "文字", hint: "走到觀眾位置看，看得清楚的最小一行就是可用的最小字。" },
  { id: "motion", name: "動態", hint: "觀察直線和圓等速移動時有沒有延遲、撕裂或殘影。" },
];

export const TEXT_SAMPLE = "用手機畫一筆，亂入大螢幕";
export const TEXT_PERCENTS = [2, 3, 4, 6, 8];

const RAW_BRAND_COLORS = [
  { name: "青", hex: "#40C2C2" },
  { name: "粉紅", hex: "#E35097" },
  { name: "霧白", hex: "#F6F8F7" },
  { name: "炭灰", hex: "#414141" },
  { name: "淺灰", hex: "#A7A9AA" },
  { name: "墨青", hex: "#006F73" },
];

const RAW_BASIC_COLORS = [
  { name: "紅", hex: "#FF0000" },
  { name: "綠", hex: "#00FF00" },
  { name: "藍", hex: "#0000FF" },
  { name: "黑", hex: "#000000" },
  { name: "白", hex: "#FFFFFF" },
];

// 只接受六位十六進位色碼，開頭的井字號可省略。格式不符會拋出錯誤。
export function parseHex(hex) {
  const clean = hex.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) {
    throw new Error(`無效色碼：${hex}`);
  }
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

// 先把 sRGB 色彩數值換成線性強度，才能按紅、綠、藍的權重算相對亮度。
function linearizeChannel(channel) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const { r, g, b } = parseHex(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

export function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** 挑對比度較高的純黑或純白，確保每塊色票的文字都達到 WCAG AA 以上。 */
export function pickTextColor(bgHex) {
  return contrastRatio(bgHex, "#000000") >= contrastRatio(bgHex, "#FFFFFF") ? "#000000" : "#FFFFFF";
}

export const BRAND_COLORS = RAW_BRAND_COLORS.map((item) => ({
  ...item,
  textColor: pickTextColor(item.hex),
}));

export const BASIC_COLORS = RAW_BASIC_COLORS.map((item) => ({
  ...item,
  textColor: pickTextColor(item.hex),
}));

/** 換頁時頭尾相連，現場反覆檢查不用按回頭。 */
export function stepPatternIndex(current, delta, total = PATTERNS.length) {
  if (total <= 0) return 0;
  return (((current + delta) % total) + total) % total;
}

// 數字鍵從 1 開始，畫面索引從 0 開始；0 是隱藏的乖乖畫面。回傳 null 時由瀏覽器照常處理。
export function mapKeyToAction(key, total = PATTERNS.length) {
  if (key === "ArrowRight" || key === " " || key === "PageDown") return { type: "next" };
  if (key === "ArrowLeft" || key === "PageUp") return { type: "prev" };
  if (key === "f" || key === "F") return { type: "fullscreen" };
  if (key === "h" || key === "H") return { type: "toggleHud" };
  if (key === "Escape") return { type: "exit" };
  if (key === "0") return { type: "snack" };
  if (/^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    if (index < total) return { type: "goto", index };
  }
  return null;
}

export function directionFromTap(clientX, viewportWidth) {
  return clientX < viewportWidth / 2 ? -1 : 1;
}

export function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

// 依視窗大小和裝置像素比換算實體像素，無法從這裡得知投影機的原生解析度。
export function calcActualResolution(cssWidth, cssHeight, dpr = 1) {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return {
    cssWidth: Math.round(cssWidth),
    cssHeight: Math.round(cssHeight),
    dpr: safeDpr,
    width: Math.round(cssWidth * safeDpr),
    height: Math.round(cssHeight * safeDpr),
  };
}

export function formatAspectRatio(width, height) {
  const w = Math.round(width);
  const h = Math.round(height);
  if (w <= 0 || h <= 0) return "—";
  const divisor = gcd(w, h);
  const rw = w / divisor;
  const rh = h / divisor;
  // 投影機規格習慣寫 16:10 而非約分後的 8:5。
  if (rw === 8 && rh === 5) return "16:10";
  if (rw === 5 && rh === 8) return "10:16";
  if (Math.max(rw, rh) <= 32) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

export function calcBoundsMetrics(width, height) {
  const shortSide = Math.min(width, height);
  // 安全框每邊都要內縮。左右各留 2.5% 就剩 95% 的寬度，高度也一樣。
  const safe25 = {
    label: "2.5% 安全框",
    x: width * 0.025,
    y: height * 0.025,
    w: width * 0.95,
    h: height * 0.95,
  };
  const safe5 = {
    label: "5% 安全框",
    x: width * 0.05,
    y: height * 0.05,
    w: width * 0.9,
    h: height * 0.9,
  };
  return {
    cx: width / 2,
    cy: height / 2,
    circleRadius: shortSide * 0.32,
    cornerLength: Math.max(20, Math.min(64, Math.round(shortSide * 0.06))),
    gridStep: Math.max(32, Math.round(shortSide / 12)),
    safe25,
    safe5,
  };
}

export function buildGrayscaleSteps(count = 11) {
  const steps = [];
  for (let i = 0; i < count; i += 1) {
    // 11 階含純黑和純白，中間只有 10 段間距。
    const ratio = count > 1 ? i / (count - 1) : 0;
    const value = Math.round(ratio * 255);
    const channel = value.toString(16).padStart(2, "0").toUpperCase();
    const hex = `#${channel}${channel}${channel}`;
    let tag = "";
    if (i === 0) tag = "最暗";
    else if (i === 1) tag = "次暗";
    else if (i === count - 2) tag = "次亮";
    else if (i === count - 1) tag = "最亮";
    steps.push({
      index: i,
      percent: Math.round(ratio * 100),
      value,
      hex,
      textColor: pickTextColor(hex),
      tag,
    });
  }
  return steps;
}

// 排版用未取整的 fontPx。標示用的兩種像素值各自換算後才四捨五入。
export function calcTextSizes(viewportHeight, dpr = 1, percents = TEXT_PERCENTS) {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return percents.map((percent) => {
    const fontPx = (viewportHeight * percent) / 100;
    return {
      percent,
      fontPx,
      cssPx: Math.round(fontPx),
      physicalPx: Math.round(fontPx * safeDpr),
    };
  });
}

/** 用三角波算出等速往返位移，方便肉眼看出掉格或撕裂。 */
export function calcPingPongPosition(elapsedMs, travelDistance, cycleDurationMs = 4000) {
  if (travelDistance <= 0 || cycleDurationMs <= 0) return 0;
  const phase = (((elapsedMs % cycleDurationMs) + cycleDurationMs) % cycleDurationMs) / cycleDurationMs;
  const ratio = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
  return ratio * travelDistance;
}

// 相鄰兩個時間點才算一段。時間以毫秒計，無法算出畫格率時回傳 null。
export function calcFps(timestamps) {
  if (!Array.isArray(timestamps) || timestamps.length < 2) return null;
  const span = timestamps[timestamps.length - 1] - timestamps[0];
  if (span <= 0) return null;
  return Math.round(((timestamps.length - 1) * 1000) / span);
}
