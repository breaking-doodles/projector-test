// 檢查 standby-core.js、待機頁素材和部署清單，並在記憶體裡模擬 sw.js 的離線行為。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import vm from "node:vm";
import {
  STORAGE_KEY,
  SCREENS,
  MAX_TITLE,
  MAX_MESSAGE,
  defaultSettings,
  parseSettings,
  displayText,
  nextOccurrence,
  minutesFromNow,
  describeTarget,
  countdownState,
  keyToAction,
  screenFromHash,
} from "../standby-core.js";

const rootUrl = (rel) => new URL(`../${rel}`, import.meta.url);
const readText = (rel) => readFileSync(rootUrl(rel), "utf8");

/** 從 sw.js 取出預存清單陣列。 */
function readPrecacheList() {
  const source = readText("sw.js");
  const match = /const\s+PRECACHE_URLS\s*=\s*(\[[\s\S]*?\]);/.exec(source);
  assert.ok(match, "sw.js 應該定義 PRECACHE_URLS");
  return vm.runInNewContext(match[1]);
}

/** 從 sw.js 取出目前快取名稱。 */
function readCacheName() {
  const source = readText("sw.js");
  const prefix = /const\s+CACHE_PREFIX\s*=\s*"([^"]+)";/.exec(source);
  const suffix = /const\s+CACHE_NAME\s*=\s*`\$\{CACHE_PREFIX\}([^`]+)`;/.exec(source);
  assert.ok(prefix && suffix, "sw.js 應該定義 CACHE_PREFIX 與 CACHE_NAME");
  return `${prefix[1]}${suffix[1]}`;
}

/** 遞迴列出某資料夾下所有符合副檔名的相對路徑（POSIX 格式）。 */
function listFiles(dirRel, ext) {
  const out = [];
  for (const entry of readdirSync(rootUrl(dirRel), { withFileTypes: true })) {
    const rel = posix.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(rel, ext));
    } else if (!ext || entry.name.endsWith(ext)) {
      out.push(rel);
    }
  }
  return out;
}

/** 取出 CSS 裡的本地 url(...) 並換算成網站根目錄相對路徑。 */
function extractCssUrls(cssPath) {
  const css = readText(cssPath);
  const baseDir = posix.dirname(cssPath);
  const refs = [];
  for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]+))\s*\)/g)) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!raw || raw.startsWith("data:") || raw.startsWith("#") || /^(?:https?:)?\/\//.test(raw)) {
      continue;
    }
    const clean = raw.split(/[?#]/)[0];
    if (!clean) continue;
    refs.push(posix.normalize(posix.join(baseDir, clean)));
  }
  return refs;
}

/** 測試 sw.js 用的簡易記憶體 Service Worker 環境。 */
function createSwHarness({
  fetchImpl,
  initialCaches = {},
  scope = "https://breaking-doodles.github.io/projector-test/",
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
}) {
  const store = new Map();
  for (const [name, entries] of Object.entries(initialCaches)) {
    store.set(name, new Map(Object.entries(entries)));
  }

  function makeCache(name) {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name);
    return {
      async put(req, res) {
        const key = typeof req === "string" ? req : req.url;
        map.set(key, res);
      },
      async match(req, opts = {}) {
        const key = typeof req === "string" ? req : req.url;
        if (map.has(key)) return map.get(key);
        if (opts.ignoreSearch) {
          const target = new URL(key);
          target.search = "";
          target.hash = "";
          for (const [k, v] of map.entries()) {
            const candidate = new URL(k);
            candidate.search = "";
            candidate.hash = "";
            if (candidate.href === target.href) return v;
          }
        }
        return undefined;
      },
    };
  }

  const listeners = new Map();
  const selfObj = {
    location: new URL(`${scope}sw.js`),
    registration: { scope },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
  };

  const sandbox = {
    self: selfObj,
    URL,
    Request,
    Response,
    Promise,
    setTimeout: setTimeoutImpl,
    clearTimeout: clearTimeoutImpl,
    fetch: fetchImpl,
    caches: {
      async open(name) {
        return makeCache(name);
      },
      async keys() {
        return [...store.keys()];
      },
      async delete(name) {
        return store.delete(name);
      },
    },
  };

  // 讓 sw.js 在模擬環境註冊事件。測試可直接觸發事件，網路回應由各案例提供。
  vm.runInNewContext(readText("sw.js"), sandbox);
  return { listeners, store };
}

test("常數與三張畫面順序符合規格，defaultSettings 每次回傳獨立複本", () => {
  assert.equal(STORAGE_KEY, "breaking-doodles-standby-v1");
  assert.equal(MAX_TITLE, 16);
  assert.equal(MAX_MESSAGE, 40);
  assert.deepEqual(
    SCREENS.map((s) => s.id),
    ["tidy", "soon", "closed"],
  );
  assert.deepEqual(
    SCREENS.map((s) => s.name),
    ["整理中", "即將開始", "今日結束"],
  );

  const a = defaultSettings();
  const b = defaultSettings();
  assert.equal(a.screen, "tidy");
  assert.equal(a.countdownTo, null);
  a.texts.tidy.title = "改過";
  assert.equal(b.texts.tidy.title, "整理中，馬上回來");
});

test("parseSettings 遇到壞 JSON、null、非物件或壞欄位會逐欄退回預設", () => {
  const defaults = defaultSettings();
  for (const bad of [null, undefined, "", "{壞掉", "null", "123", "[]", '"hello"']) {
    assert.deepEqual(parseSettings(bad), defaults);
  }

  // 單一欄位壞掉時只退回該欄，其他有效欄位保留
  const partial = parseSettings(
    JSON.stringify({
      screen: "unknown",
      texts: {
        tidy: { title: 999, message: "自訂說明" },
        soon: "not-an-object",
        closed: { title: "", message: "" },
      },
      countdownTo: 1800000000000,
    }),
  );
  assert.equal(partial.screen, "tidy");
  assert.equal(partial.texts.tidy.title, defaults.texts.tidy.title);
  assert.equal(partial.texts.tidy.message, "自訂說明");
  assert.deepEqual(partial.texts.soon, defaults.texts.soon);
  assert.deepEqual(partial.texts.closed, { title: "", message: "" });
  assert.equal(partial.countdownTo, 1800000000000);

  // 壞 countdownTo 退回 null
  for (const badTime of ["12345", -1, true, {}, []]) {
    const parsed = parseSettings(JSON.stringify({ screen: "soon", countdownTo: badTime }));
    assert.equal(parsed.screen, "soon");
    assert.equal(parsed.countdownTo, null);
  }
});

test("parseSettings 依 Unicode code point 截字，不會把 emoji 切壞", () => {
  // 每個 🎨 佔 2 個 UTF-16 code unit，但只算 1 個字元
  const longEmojiTitle = "🎨".repeat(20);
  const longEmojiMsg = "✨亂入".repeat(20); // 60 個 code point
  const parsed = parseSettings(
    JSON.stringify({
      screen: "soon",
      texts: {
        soon: { title: longEmojiTitle, message: longEmojiMsg },
      },
    }),
  );

  assert.equal(Array.from(parsed.texts.soon.title).length, MAX_TITLE);
  assert.equal(parsed.texts.soon.title, "🎨".repeat(16));
  assert.equal(Array.from(parsed.texts.soon.message).length, MAX_MESSAGE);
  // 確保沒有被截出孤立 surrogate
  assert.doesNotMatch(parsed.texts.soon.title, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  assert.doesNotMatch(parsed.texts.soon.message, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
});

test("displayText：標題空白用預設、說明空白回傳空字串", () => {
  const settings = defaultSettings();
  assert.deepEqual(displayText(settings, "tidy"), {
    title: "整理中，馬上回來",
    message: "塗鴉們正在歸位，請稍等一下",
  });

  settings.texts.tidy = { title: "   ", message: "   " };
  assert.deepEqual(displayText(settings, "tidy"), {
    title: "整理中，馬上回來",
    message: "",
  });

  settings.texts.soon = { title: "馬上開展", message: "  歡迎入場  " };
  assert.deepEqual(displayText(settings, "soon"), {
    title: "馬上開展",
    message: "歡迎入場",
  });

  // 壞設定或未知 id 也不會炸掉
  assert.deepEqual(displayText(null, "unknown"), {
    title: "整理中，馬上回來",
    message: "塗鴉們正在歸位，請稍等一下",
  });
});

test("nextOccurrence 處理同日、等於現在、已過、跨午夜、跨年與錯格式", () => {
  const d = (y, m, day, h, min, s = 0, ms = 0) => new Date(y, m - 1, day, h, min, s, ms).getTime();

  // 今天還沒到
  assert.equal(nextOccurrence("14:30", d(2026, 12, 30, 14, 0)), d(2026, 12, 30, 14, 30));
  // 剛好等於現在 -> 明天
  assert.equal(nextOccurrence("14:30", d(2026, 12, 30, 14, 30, 0, 0)), d(2026, 12, 31, 14, 30));
  // 剛過 1 毫秒 -> 明天
  assert.equal(nextOccurrence("14:30", d(2026, 12, 30, 14, 30, 0, 1)), d(2026, 12, 31, 14, 30));
  // 跨午夜：23:50 設 00:10 -> 隔天 00:10
  assert.equal(nextOccurrence("00:10", d(2026, 12, 30, 23, 50)), d(2026, 12, 31, 0, 10));
  // 跨年：12/31 23:55 設 00:05 -> 隔年 1/1 00:05
  assert.equal(nextOccurrence("00:05", d(2026, 12, 31, 23, 55)), d(2027, 1, 1, 0, 5));

  // 格式錯誤回 null
  for (const bad of ["", "9:05", "24:00", "23:60", "-1:00", "12:30:00", "ab:cd", null, undefined]) {
    assert.equal(nextOccurrence(bad, d(2026, 12, 30, 10, 0)), null);
  }
});

test("minutesFromNow 正確加分鐘數並處理跨午夜與無效輸入", () => {
  const base = new Date(2026, 11, 30, 23, 50, 0, 0).getTime();
  assert.equal(minutesFromNow(15, base), new Date(2026, 11, 31, 0, 5, 0, 0).getTime());
  assert.equal(minutesFromNow(5, 1000), 301_000);
  assert.equal(minutesFromNow(-5, base), null);
  assert.equal(minutesFromNow(Number.NaN, base), null);
});

test("describeTarget 區分今天、明天（含跨午夜）、更遠日期與時間已過", () => {
  const d = (y, m, day, h, min) => new Date(y, m - 1, day, h, min, 0, 0).getTime();

  assert.equal(describeTarget(d(2026, 12, 30, 14, 30), d(2026, 12, 30, 10, 0)), "今天 14:30");
  assert.equal(describeTarget(d(2026, 12, 30, 9, 5), d(2026, 12, 30, 8, 0)), "今天 09:05");
  // 跨午夜：23:50 看隔天 00:10，即使不到 24 小時也必須寫「明天」
  assert.equal(describeTarget(d(2026, 12, 31, 0, 10), d(2026, 12, 30, 23, 50)), "明天 00:10");
  assert.equal(describeTarget(d(2026, 12, 31, 10, 0), d(2026, 12, 30, 14, 0)), "明天 10:00");
  // 更遠（含跨年）用 M/D HH:MM
  assert.equal(describeTarget(d(2027, 1, 3, 10, 0), d(2026, 12, 31, 23, 0)), "1/3 10:00");
  // 剛好 0 與過去 -> 時間已過
  assert.equal(describeTarget(d(2026, 12, 30, 10, 0), d(2026, 12, 30, 10, 0)), "時間已過");
  assert.equal(describeTarget(d(2026, 12, 30, 9, 59), d(2026, 12, 30, 10, 0)), "時間已過");
  assert.equal(describeTarget(null, d(2026, 12, 30, 10, 0)), "");
});

test("countdownState 處理無倒數、無條件進位、1 小時邊界、剛好 0 與負數", () => {
  const now = 1_000_000;
  assert.deepEqual(countdownState(null, now), { kind: "none", text: "" });
  assert.deepEqual(countdownState(undefined, now), { kind: "none", text: "" });
  // 剛好 0 與負數 -> done，不出現負數
  assert.deepEqual(countdownState(now, now), { kind: "done", text: "馬上開始" });
  assert.deepEqual(countdownState(now - 5000, now), { kind: "done", text: "馬上開始" });
  // 剩 1 毫秒無條件進位為 00:01
  assert.deepEqual(countdownState(now + 1, now), { kind: "running", text: "00:01" });
  // 5 分 9 秒
  assert.deepEqual(countdownState(now + 309_000, now), { kind: "running", text: "05:09" });
  // 59 分 59 秒
  assert.deepEqual(countdownState(now + 3_599_000, now), { kind: "running", text: "59:59" });
  // 59 分 59 秒 + 1 毫秒 -> 無條件進位到 1:00:00
  assert.deepEqual(countdownState(now + 3_599_001, now), { kind: "running", text: "1:00:00" });
  // 1 小時 5 分 9 秒
  assert.deepEqual(countdownState(now + 3_909_000, now), { kind: "running", text: "1:05:09" });
});

test("keyToAction 與 screenFromHash 對應正確", () => {
  assert.deepEqual(keyToAction("1"), { type: "show", index: 0 });
  assert.deepEqual(keyToAction("2"), { type: "show", index: 1 });
  assert.deepEqual(keyToAction("3"), { type: "show", index: 2 });
  assert.equal(keyToAction("0"), null);
  assert.equal(keyToAction("4"), null);
  assert.deepEqual(keyToAction("ArrowRight"), { type: "next" });
  assert.deepEqual(keyToAction(" "), { type: "next" });
  assert.deepEqual(keyToAction("ArrowLeft"), { type: "prev" });
  assert.deepEqual(keyToAction("f"), { type: "fullscreen" });
  assert.deepEqual(keyToAction("F"), { type: "fullscreen" });
  assert.deepEqual(keyToAction("h"), { type: "toggleHud" });
  assert.deepEqual(keyToAction("H"), { type: "toggleHud" });
  assert.deepEqual(keyToAction("Escape"), { type: "exit" });
  assert.equal(keyToAction("x"), null);

  assert.equal(screenFromHash("#tidy"), "tidy");
  assert.equal(screenFromHash("#soon"), "soon");
  assert.equal(screenFromHash("#closed"), "closed");
  assert.equal(screenFromHash("soon"), "soon");
  assert.equal(screenFromHash(""), null);
  assert.equal(screenFromHash("#"), null);
  assert.equal(screenFromHash("#other"), null);
  assert.equal(screenFromHash(null), null);
});

test("sw.js 預存清單包含所有 assets SVG、主要字型與 kit.css 的圖片", () => {
  const precache = readPrecacheList();
  const precacheSet = new Set(precache);

  // assets/ 底下除了 share.png 之外的所有 SVG 都在預存清單裡
  for (const svg of listFiles("assets", ".svg")) {
    assert.ok(precacheSet.has(svg), `sw.js 預存清單缺少 SVG：${svg}`);
  }
  assert.ok(!precacheSet.has("assets/share.png"), "share.png 不用放進預存清單");

  // fonts/ 最上層 5 個 woff2 都在預存清單裡
  const topFonts = readdirSync(rootUrl("fonts"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".woff2"))
    .map((entry) => `fonts/${entry.name}`);
  assert.equal(topFonts.length, 5);
  for (const font of topFonts) {
    assert.ok(precacheSet.has(font), `sw.js 預存清單缺少字型：${font}`);
  }

  // styles/kit.css 的 url() 圖片都在預存清單裡
  for (const ref of extractCssUrls("styles/kit.css")) {
    assert.ok(precacheSet.has(ref), `kit.css 引用的檔案不在預存清單：${ref}`);
  }

  assert.ok(precacheSet.has("./"));
});

test("sw.js 預存清單裡的檔案都實際存在", () => {
  const precache = readPrecacheList();
  for (const item of precache) {
    if (item === "./") continue;
    assert.ok(existsSync(rootUrl(item)), `預存清單的檔案不存在：${item}`);
  }
});

test("standby.html 引用的本地檔案與 styles/standby.css 的 url() 圖片都在 sw.js 預存清單裡", () => {
  const precacheSet = new Set(readPrecacheList());

  assert.ok(existsSync(rootUrl("standby.html")), "standby.html 尚未建立");
  const html = readText("standby.html");
  for (const [, ref] of html.matchAll(/\b(?:href|src)="([^"#][^"]*)"/g)) {
    if (ref.startsWith("/doodle-portal/") || /^(?:https?:)?\/\//.test(ref) || ref.startsWith("data:")) {
      continue;
    }
    const clean = ref.split(/[?#]/)[0];
    assert.ok(existsSync(rootUrl(clean)), `standby.html 引用的檔案不存在：${clean}`);
    assert.ok(precacheSet.has(clean), `standby.html 引用的檔案不在 sw.js 預存清單：${clean}`);
  }

  assert.ok(existsSync(rootUrl("styles/standby.css")), "styles/standby.css 尚未建立");
  for (const ref of extractCssUrls("styles/standby.css")) {
    assert.ok(existsSync(rootUrl(ref)), `styles/standby.css 引用的檔案不存在：${ref}`);
    assert.ok(precacheSet.has(ref), `styles/standby.css 引用的檔案不在 sw.js 預存清單：${ref}`);
  }
});

test("sw.js 行為：只刪同開頭舊快取、offline-status 補抓、導覽 ignoreSearch 與安裝失敗檢查", async () => {
  const scope = "https://breaking-doodles.github.io/projector-test/";
  const cacheName = readCacheName();
  const fetchedOptions = [];

  // 1. 安裝時若任一檔案回 404，整個安裝應該失敗且不寫入錯誤回應
  {
    const { listeners, store } = createSwHarness({
      scope,
      fetchImpl: async (url, opts) => {
        fetchedOptions.push(opts);
        if (String(url).endsWith("standby.html")) {
          return new Response("not found", { status: 404 });
        }
        return new Response("ok", { status: 200 });
      },
    });
    let waitPromise;
    listeners.get("install")({ waitUntil: (p) => (waitPromise = p) });
    await assert.rejects(waitPromise);
    assert.equal(fetchedOptions[0]?.cache, "reload");
    assert.equal(store.get(cacheName)?.has(`${scope}standby.html`), false);
  }

  // 2. activate 只刪 projector-test-* 舊快取，保留其他工具快取
  {
    const { listeners, store } = createSwHarness({
      scope,
      initialCaches: {
        "projector-test-v0": { [`${scope}index.html`]: new Response("old") },
        [cacheName]: { [`${scope}index.html`]: new Response("new") },
        "doodle-portal-v1": { "https://breaking-doodles.github.io/doodle-portal/": new Response("other") },
      },
      fetchImpl: async () => new Response("ok", { status: 200 }),
    });
    let waitPromise;
    listeners.get("activate")({ waitUntil: (p) => (waitPromise = p) });
    await waitPromise;
    assert.equal(store.has("projector-test-v0"), false);
    assert.equal(store.has(cacheName), true);
    assert.equal(store.has("doodle-portal-v1"), true);
  }

  // 3. offline-status 會檢查並補抓缺少的檔案；離線導覽帶 ?query 也能命中快取
  {
    const { listeners } = createSwHarness({
      scope,
      fetchImpl: async (req) => {
        const u = typeof req === "string" ? req : req.url;
        if (u.includes("?from=qr")) throw new Error("offline");
        return new Response(`body:${u}`, { status: 200 });
      },
    });
    let reply;
    let waitPromise;
    listeners.get("message")({
      data: { type: "offline-status" },
      ports: [{ postMessage: (msg) => (reply = msg) }],
      waitUntil: (p) => (waitPromise = p),
    });
    await waitPromise;
    // 回覆物件來自另一個執行環境，先展開成本地物件，避免嚴格比對時原型不同。
    assert.deepEqual({ ...reply }, { ready: true });

    // 離線導覽 standby.html?from=qr 命中快取
    let respondPromise;
    const waitTasks = [];
    listeners.get("fetch")({
      request: { method: "GET", mode: "navigate", destination: "document", url: `${scope}standby.html?from=qr` },
      respondWith: (p) => (respondPromise = p),
      waitUntil: (p) => waitTasks.push(p),
    });
    const res = await respondPromise;
    await Promise.all(waitTasks);
    assert.equal(await res.text(), `body:${scope}standby.html`);

    // 非 GET、跨來源、或不在 scope 內都不攔截
    for (const req of [
      { method: "POST", url: `${scope}standby.html` },
      { method: "GET", url: "https://example.com/projector-test/index.html" },
      { method: "GET", url: "https://breaking-doodles.github.io/doodle-portal/" },
    ]) {
      let intercepted = false;
      listeners.get("fetch")({
        request: req,
        respondWith: () => (intercepted = true),
        waitUntil: () => {},
      });
      assert.equal(intercepted, false);
    }
  }

  // 4. 網路晚於 3 秒才回：先回快取，但 waitUntil 仍會更新快取；字型先用快取，罕用字用到才存
  {
    let resolveSlowFetch;
    let scheduledMs = 0;
    let triggerTimeout;
    const { listeners, store } = createSwHarness({
      scope,
      initialCaches: {
        [cacheName]: {
          [`${scope}standby.html`]: new Response("cached-v1", { status: 200 }),
          [`${scope}fonts/sarasa-mono-tc-bold.woff2`]: new Response("main-font", { status: 200 }),
        },
      },
      setTimeoutImpl: (fn, ms) => {
        scheduledMs = ms;
        triggerTimeout = fn;
        return 1;
      },
      clearTimeoutImpl: () => {},
      fetchImpl: (req) => {
        const u = typeof req === "string" ? req : req.url;
        if (u.endsWith("standby.html")) {
          return new Promise((resolve) => {
            resolveSlowFetch = resolve;
          });
        }
        if (u.includes("fonts/rare/")) {
          return Promise.resolve(new Response("rare-font", { status: 200 }));
        }
        throw new Error(`不應打網路：${u}`);
      },
    });

    // 慢網路：超過 3 秒先回快取，晚回後仍更新快取
    let respondPromise;
    const waitTasks = [];
    listeners.get("fetch")({
      request: { method: "GET", mode: "navigate", destination: "document", url: `${scope}standby.html` },
      respondWith: (p) => (respondPromise = p),
      waitUntil: (p) => waitTasks.push(p),
    });
    assert.equal(scheduledMs, 3000);
    // 手動觸發逾時，再讓網路回覆，確保測試順序固定，也不用真的等三秒。
    triggerTimeout();
    const firstRes = await respondPromise;
    assert.equal(await firstRes.text(), "cached-v1");

    resolveSlowFetch(new Response("fresh-v2", { status: 200 }));
    await Promise.all(waitTasks);
    const updated = store.get(cacheName).get(`${scope}standby.html`);
    assert.equal(await updated.text(), "fresh-v2");

    // 主要字型直接命中快取（不觸發 fetch）
    let fontResPromise;
    listeners.get("fetch")({
      request: { method: "GET", mode: "cors", destination: "font", url: `${scope}fonts/sarasa-mono-tc-bold.woff2` },
      respondWith: (p) => (fontResPromise = p),
      waitUntil: () => {},
    });
    assert.equal(await (await fontResPromise).text(), "main-font");

    // 罕用字字型首次抓網路並寫入快取
    let rareResPromise;
    const rareUrl = `${scope}fonts/rare/genseki-tw-400-000.woff2`;
    listeners.get("fetch")({
      request: { method: "GET", mode: "cors", destination: "font", url: rareUrl },
      respondWith: (p) => (rareResPromise = p),
      waitUntil: () => {},
    });
    assert.equal(await (await rareResPromise).text(), "rare-font");
    assert.equal(store.get(cacheName).has(rareUrl), true);
  }
});

test("GitHub Pages workflow 有打包 standby.html", () => {
  const yml = readText(".github/workflows/pages.yml");
  const packLine = yml
    .split(/\r?\n/)
    .find((line) => line.includes("cp -r") && line.includes("_site/"));
  assert.ok(packLine, "找不到打包 _site/ 的指令");
  assert.match(packLine, /\bstandby\.html\b/, "打包清單必須包含 standby.html");
  assert.match(packLine, /\bindex\.html\b/, "打包清單必須包含 index.html");
  assert.match(packLine, /\*\.js\b/, "打包清單必須包含 *.js");
});

test("超出日期範圍的倒數時間退回不倒數", () => {
  assert.equal(parseSettings('{"countdownTo":1e20}').countdownTo, null);
});
