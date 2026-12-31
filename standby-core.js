/** 大螢幕待機頁的純函式與設定預設，不碰 DOM 方便用 node:test 驗證。 */

// standby.js 用這個鍵讀寫整份設定。換鍵後就讀不到原本的設定。
export const STORAGE_KEY = "breaking-doodles-standby-v1";
export const MAX_TITLE = 16;
export const MAX_MESSAGE = 40;

// 順序決定縮圖和數字鍵，id 同時用在網址、儲存的文字和待機頁樣式。
export const SCREENS = [
  { id: "tidy", name: "整理中", title: "整理中，馬上回來", message: "塗鴉們正在歸位，請稍等一下" },
  { id: "soon", name: "即將開始", title: "即將開始", message: "準備好你的手機，一起來亂入" },
  { id: "closed", name: "今日結束", title: "今日結束", message: "謝謝你來亂入，我們下次見" },
];

const SCREEN_MAP = new Map(SCREENS.map((screen) => [screen.id, screen]));

/** 依 Unicode 字元（code point）截字，避免把 emoji 切成壞字元。 */
function clampText(value, max) {
  return Array.from(value).slice(0, max).join("");
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// 每次都替三張畫面建立新的文字物件，編輯或還原其中一份不會改到其他份。
export function defaultSettings() {
  const texts = {};
  for (const screen of SCREENS) {
    texts[screen.id] = { title: screen.title, message: screen.message };
  }
  return { screen: "tidy", texts, countdownTo: null };
}

/** 解析儲存的設定；壞資料逐欄退回預設，確保畫面不會壞掉。 */
export function parseSettings(jsonStringOrNull) {
  const result = defaultSettings();
  if (typeof jsonStringOrNull !== "string" || !jsonStringOrNull) return result;

  let data;
  try {
    data = JSON.parse(jsonStringOrNull);
  } catch {
    return result;
  }
  if (!isPlainObject(data)) return result;

  if (typeof data.screen === "string" && SCREEN_MAP.has(data.screen)) {
    result.screen = data.screen;
  }

  if (isPlainObject(data.texts)) {
    for (const screen of SCREENS) {
      const entry = data.texts[screen.id];
      if (!isPlainObject(entry)) continue;
      if (typeof entry.title === "string") {
        result.texts[screen.id].title = clampText(entry.title, MAX_TITLE);
      }
      if (typeof entry.message === "string") {
        result.texts[screen.id].message = clampText(entry.message, MAX_MESSAGE);
      }
    }
  }

  // 數字即使有限，也可能超出日期範圍，所以要檢查轉成日期後的結果。
  if (typeof data.countdownTo === "number" && Number.isFinite(new Date(data.countdownTo).getTime()) && data.countdownTo >= 0) {
    result.countdownTo = data.countdownTo;
  }

  return result;
}

/** 取得要顯示的標題與說明：標題空白用預設，說明空白回傳空字串。 */
export function displayText(settings, id) {
  const screen = SCREEN_MAP.get(id) ?? SCREENS[0];
  const entry = isPlainObject(settings?.texts) ? settings.texts[screen.id] : null;

  const rawTitle = typeof entry?.title === "string" ? entry.title.trim() : "";
  const title = rawTitle ? clampText(rawTitle, MAX_TITLE) : screen.title;

  let message = screen.message;
  if (typeof entry?.message === "string") {
    const rawMessage = entry.message.trim();
    message = rawMessage ? clampText(rawMessage, MAX_MESSAGE) : "";
  }

  return { title, message };
}

/** 把 "HH:MM" 轉成下一次出現的本地毫秒時間戳；已過或等於現在就是明天。 */
export function nextOccurrence(timeStr, nowMs = Date.now()) {
  if (typeof timeStr !== "string" || !Number.isFinite(nowMs)) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;

  const now = new Date(nowMs);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  if (target.getTime() <= nowMs) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

// 快捷按鈕會保留按下當下的秒數。回傳目標時刻的毫秒數，輸入無效時回傳 null。
export function minutesFromNow(min, nowMs = Date.now()) {
  const minutes = Number(min);
  if (!Number.isFinite(minutes) || minutes < 0 || !Number.isFinite(nowMs)) return null;
  return Math.round(nowMs + minutes * 60_000);
}

/** 把倒數目標時刻描述成「今天 14:30」、「明天 10:00」、「1/3 10:00」或「時間已過」。 */
export function describeTarget(targetMs, nowMs = Date.now()) {
  if (typeof targetMs !== "number" || !Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    return "";
  }
  if (targetMs <= nowMs) return "時間已過";

  const now = new Date(nowMs);
  const target = new Date(targetMs);
  const hh = String(target.getHours()).padStart(2, "0");
  const mm = String(target.getMinutes()).padStart(2, "0");
  const hm = `${hh}:${mm}`;

  // 用 UTC 整天相減算日曆天數差，不受日光節約時間影響。
  const nowDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetDay = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const dayDiff = Math.round((targetDay - nowDay) / 86_400_000);

  if (dayDiff === 0) return `今天 ${hm}`;
  if (dayDiff === 1) return `明天 ${hm}`;
  return `${target.getMonth() + 1}/${target.getDate()} ${hm}`;
}

/** 計算倒數顯示狀態；剩餘秒數無條件進位，數到 0 改顯示「馬上開始」。 */
export function countdownState(targetMs, nowMs = Date.now()) {
  if (targetMs == null || typeof targetMs !== "number" || !Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    return { kind: "none", text: "" };
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { kind: "done", text: "馬上開始" };
  }

  const totalSec = Math.ceil(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return {
    kind: "running",
    text: hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`,
  };
}

export function keyToAction(key) {
  if (key === "ArrowRight" || key === " " || key === "PageDown") return { type: "next" };
  if (key === "ArrowLeft" || key === "PageUp") return { type: "prev" };
  if (key === "f" || key === "F") return { type: "fullscreen" };
  if (key === "h" || key === "H") return { type: "toggleHud" };
  if (key === "Escape") return { type: "exit" };
  if (typeof key === "string" && /^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    if (index < SCREENS.length) return { type: "show", index };
  }
  return null;
}

// 只接受已登記的畫面代號。回傳 null 時，待機頁會留在設定或回到設定。
export function screenFromHash(hash) {
  if (typeof hash !== "string") return null;
  const id = hash.replace(/^#/, "");
  return SCREEN_MAP.has(id) ? id : null;
}
