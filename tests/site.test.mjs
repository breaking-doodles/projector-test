// 讀取 index.html、字型樣式和網站程式，檢查本機資源與分享預覽圖。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const url = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(url(name), "utf8");
const html = read("index.html");

test("頁面引用的檔案都存在，沒有外部資源", () => {
  // 直接掃描原始文字，註解裡的引用範例也會被當成檔案路徑。
  for (const [, ref] of html.matchAll(/\b(?:href|src)="([^"#][^"]*)"/g)) {
    if (ref.startsWith("/doodle-portal/")) continue;
    assert.doesNotMatch(ref, /^(?:https?:)?\/\//);
    assert.ok(existsSync(url(ref)), ref);
  }
  for (const [, ref] of read("styles/fonts.css").matchAll(/url\(([^)]+)\)/g)) {
    assert.ok(existsSync(url("styles/" + ref.replace(/['"]/g, ""))), ref);
  }
});

test("程式不連到外部網站", () => {
  for (const name of readdirSync(url(".")).filter((f) => f.endsWith(".js") && f !== "qrcode.js")) {
    assert.doesNotMatch(read(name), /fetch\(\s*["'`]https?:|import\(?\s*["']https?:|sendBeacon|XMLHttpRequest|WebSocket/, name);
  }
});

test("分享標籤和 1200 × 630 預覽圖都在", () => {
  assert.ok(html.includes('property="og:image" content="https://breaking-doodles.github.io/projector-test/assets/share.png"'));
  assert.ok(html.includes('property="og:title" content="亂入中投影測試頁"'));
  const png = readFileSync(url("assets/share.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  // PNG 的寬和高從第 16、20 位元組偏移處開始，各占 4 位元組，高位在前。
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
