// 直接測 patterns.js 的換頁、色票和尺寸計算，不需要啟動瀏覽器。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PATTERNS,
  BRAND_COLORS,
  BASIC_COLORS,
  contrastRatio,
  pickTextColor,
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
} from "../patterns.js";

test("共有 5 張測試圖，且每張都有標題與檢查提示", () => {
  assert.equal(PATTERNS.length, 5);
  assert.deepEqual(
    PATTERNS.map((p) => p.name),
    ["邊界", "顏色", "灰階", "文字", "動態"],
  );
  for (const pattern of PATTERNS) {
    assert.ok(pattern.hint.length > 0);
  }
});

test("換頁索引會循環切換", () => {
  assert.equal(stepPatternIndex(0, 1), 1);
  assert.equal(stepPatternIndex(4, 1), 0);
  assert.equal(stepPatternIndex(0, -1), 4);
  assert.equal(stepPatternIndex(2, -1), 1);
  assert.equal(stepPatternIndex(0, 7, 5), 2);
});

test("按鍵對應涵蓋換頁、1–5 跳頁、0 隱藏畫面、F、H、Esc", () => {
  assert.deepEqual(mapKeyToAction("ArrowRight"), { type: "next" });
  assert.deepEqual(mapKeyToAction(" "), { type: "next" });
  assert.deepEqual(mapKeyToAction("ArrowLeft"), { type: "prev" });
  assert.deepEqual(mapKeyToAction("1"), { type: "goto", index: 0 });
  assert.deepEqual(mapKeyToAction("5"), { type: "goto", index: 4 });
  assert.equal(mapKeyToAction("6"), null);
  assert.deepEqual(mapKeyToAction("0"), { type: "snack" });
  assert.deepEqual(mapKeyToAction("f"), { type: "fullscreen" });
  assert.deepEqual(mapKeyToAction("F"), { type: "fullscreen" });
  assert.deepEqual(mapKeyToAction("h"), { type: "toggleHud" });
  assert.deepEqual(mapKeyToAction("H"), { type: "toggleHud" });
  assert.deepEqual(mapKeyToAction("Escape"), { type: "exit" });
  assert.equal(mapKeyToAction("a"), null);
});

test("點擊左半邊上一張、右半邊下一張", () => {
  assert.equal(directionFromTap(0, 1000), -1);
  assert.equal(directionFromTap(499, 1000), -1);
  assert.equal(directionFromTap(500, 1000), 1);
  assert.equal(directionFromTap(999, 1000), 1);
});

test("實際解析度與長寬比計算正確", () => {
  assert.deepEqual(calcActualResolution(1920, 1080, 1), {
    cssWidth: 1920,
    cssHeight: 1080,
    dpr: 1,
    width: 1920,
    height: 1080,
  });
  assert.deepEqual(calcActualResolution(1920, 1080, 2), {
    cssWidth: 1920,
    cssHeight: 1080,
    dpr: 2,
    width: 3840,
    height: 2160,
  });
  assert.equal(formatAspectRatio(1024, 768), "4:3");
  assert.equal(formatAspectRatio(1920, 1080), "16:9");
  assert.equal(formatAspectRatio(3840, 2160), "16:9");
  assert.equal(formatAspectRatio(1080, 1920), "9:16");
  assert.equal(formatAspectRatio(1920, 1200), "16:10");
  assert.equal(formatAspectRatio(1366, 768), "1.78:1");
});

test("邊界測試圖的安全框與正圓半徑按比例計算", () => {
  const m = calcBoundsMetrics(1920, 1080);
  assert.equal(m.cx, 960);
  assert.equal(m.cy, 540);
  assert.equal(m.safe25.x, 48);
  assert.equal(m.safe25.y, 27);
  assert.equal(m.safe5.x, 96);
  assert.equal(m.safe5.y, 54);
  assert.ok(m.circleRadius * 2 < m.safe5.h);
});

test("顏色色票完整且每塊字色與底色對比度達 4.5 以上", () => {
  assert.equal(BRAND_COLORS.length, 6);
  assert.equal(BASIC_COLORS.length, 5);
  for (const swatch of [...BRAND_COLORS, ...BASIC_COLORS]) {
    const ratio = contrastRatio(swatch.hex, swatch.textColor);
    assert.ok(ratio >= 4.5, `${swatch.name} ${swatch.hex} 對比度不足：${ratio.toFixed(2)}`);
  }
  assert.equal(pickTextColor("#000000"), "#FFFFFF");
  assert.equal(pickTextColor("#FFFFFF"), "#000000");
});

test("灰階由黑到白共 11 階，最暗兩階與最亮兩階都有標示", () => {
  const steps = buildGrayscaleSteps();
  assert.equal(steps.length, 11);
  assert.equal(steps[0].hex, "#000000");
  assert.equal(steps[0].percent, 0);
  assert.equal(steps[10].hex, "#FFFFFF");
  assert.equal(steps[10].percent, 100);
  assert.equal(steps[0].tag, "最暗");
  assert.equal(steps[1].tag, "次暗");
  assert.equal(steps[9].tag, "次亮");
  assert.equal(steps[10].tag, "最亮");
  for (let i = 2; i <= 8; i += 1) {
    assert.equal(steps[i].tag, "");
  }
  for (const step of steps) {
    assert.ok(contrastRatio(step.hex, step.textColor) >= 4.5, `灰階 ${step.percent}% 對比不足`);
  }
});

test("文字測試字級為畫面高度的 2%、3%、4%、6%、8%", () => {
  const sizes = calcTextSizes(1080, 1);
  assert.deepEqual(
    sizes.map((s) => ({ percent: s.percent, cssPx: s.cssPx, physicalPx: s.physicalPx })),
    [
      { percent: 2, cssPx: 22, physicalPx: 22 },
      { percent: 3, cssPx: 32, physicalPx: 32 },
      { percent: 4, cssPx: 43, physicalPx: 43 },
      { percent: 6, cssPx: 65, physicalPx: 65 },
      { percent: 8, cssPx: 86, physicalPx: 86 },
    ],
  );
  // 1080 的 8% 是 86.4。先乘 2 再四捨五入才是 173，先取整會少一個像素。
  const hidpi = calcTextSizes(1080, 2);
  assert.equal(hidpi[4].physicalPx, 173);
});

test("動態等速位移與 FPS 計算正確", () => {
  assert.equal(calcPingPongPosition(0, 1000, 4000), 0);
  assert.equal(calcPingPongPosition(1000, 1000, 4000), 500);
  assert.equal(calcPingPongPosition(2000, 1000, 4000), 1000);
  assert.equal(calcPingPongPosition(3000, 1000, 4000), 500);
  assert.equal(calcPingPongPosition(4000, 1000, 4000), 0);

  assert.equal(calcFps([]), null);
  assert.equal(calcFps([100]), null);
  // 61 個時間點跨越 1000ms = 60 格/秒
  const frames60 = Array.from({ length: 61 }, (_, i) => i * (1000 / 60));
  assert.equal(calcFps(frames60), 60);
});
