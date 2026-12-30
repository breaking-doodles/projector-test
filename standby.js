import {
  STORAGE_KEY, SCREENS, MAX_TITLE, MAX_MESSAGE, defaultSettings, parseSettings,
  displayText, nextOccurrence, minutesFromNow, describeTarget, countdownState,
  keyToAction, screenFromHash,
} from "./standby-core.js";

const byId = id => document.getElementById(id);
const stage = byId("stage");
const hud = byId("hud");
const time = byId("time");
const previews = new Map();
let settings;
try {
  settings = parseSettings(localStorage.getItem(STORAGE_KEY));
} catch {
  settings = defaultSettings();
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 禁用儲存空間時仍可在本頁操作。
  }
}

function render(host, id) {
  const poster = byId("art").content.firstElementChild.cloneNode(true);
  poster.classList.add(id);
  host.replaceChildren(poster);
  updateText(poster, id);
  return poster;
}

function updateText(poster, id) {
  const { title, message } = displayText(settings, id);
  poster.querySelector("strong").textContent = title;
  poster.querySelector(".message").textContent = message;
  poster.classList.toggle("medium", [...title].length > 4);
  poster.classList.toggle("long", [...title].length > 8);
  poster.classList.toggle("verbose", [...message].length > 20);
}

for (const [index, { id, name }] of SCREENS.entries()) {
  const button = document.createElement("button");
  const frame = document.createElement("span");
  frame.className = "frame";
  frame.setAttribute("aria-hidden", "true");
  button.textContent = (index + 1) + "　" + name;
  button.prepend(frame);
  button.onclick = () => select(id);
  byId("choices").append(button);
  previews.set(id, render(frame, id));
}

function select(id) {
  settings.screen = id;
  for (const [key, poster] of previews) {
    poster.closest("button").setAttribute("aria-pressed", String(key === id));
  }
  const screen = SCREENS.find(item => item.id === id);
  byId("editing").textContent = screen.name;
  byId("title").placeholder = screen.title;
  byId("title").value = settings.texts[id].title;
  byId("message").value = settings.texts[id].message;
  byId("countdown").hidden = id !== "soon";
  save();
}

for (const [key, limit] of [["title", MAX_TITLE], ["message", MAX_MESSAGE]]) {
  const field = byId(key);
  function edit(event) {
    if (event.isComposing) return;
    const value = [...field.value].slice(0, limit).join("");
    if (field.value !== value) field.value = value;
    settings.texts[settings.screen][key] = value;
    updateText(previews.get(settings.screen), settings.screen);
    save();
  }
  field.oninput = edit;
  field.oncompositionend = edit;
}

byId("reset").onclick = () => {
  const id = settings.screen;
  settings.texts[id] = defaultSettings().texts[id];
  updateText(previews.get(id), id);
  select(id);
};

function tick() {
  const now = Date.now();
  const target = settings.countdownTo;
  const { kind, text } = countdownState(target, now);
  for (const timer of document.querySelectorAll(".soon .timer")) {
    const value = kind === "none" ? "" : text;
    if (timer.textContent !== value) timer.textContent = value;
    timer.dataset.kind = kind;
  }
  const label = target === null ? "不倒數" : describeTarget(target, now);
  if (byId("target").textContent !== label) byId("target").textContent = label;
}

function setTarget(target) {
  settings.countdownTo = target;
  time.value = target === null ? "" : new Date(target).toTimeString().slice(0, 5);
  tick();
  save();
}

time.onchange = () => setTarget(nextOccurrence(time.value, Date.now()));
byId("clear").onclick = () => setTarget(null);
for (const minutes of [5, 10, 15, 30]) {
  const button = document.createElement("button");
  button.className = "kit-button";
  button.textContent = minutes + " 分鐘後";
  button.onclick = () => setTarget(minutesFromNow(minutes, Date.now()));
  byId("clear").before(button);
}

let lock;
let requesting = false;
async function acquireLock() {
  if (stage.hidden || document.hidden || requesting || !navigator.wakeLock || (lock && !lock.released)) return;
  requesting = true;
  try {
    lock = await navigator.wakeLock.request("screen");
    if (stage.hidden) await lock.release();
  } catch {
    // 省電模式可能拒絕防休眠。
  } finally {
    requesting = false;
  }
}

let idle;
function showHud(visible) {
  clearTimeout(idle);
  if (!visible && hud.contains(document.activeElement)) stage.focus();
  hud.hidden = !visible;
  stage.classList.toggle("idle", !visible);
  if (visible) idle = setTimeout(() => showHud(false), 3000);
}
stage.onpointermove = stage.onpointerdown = () => showHud(true);

function show(id) {
  select(id);
  byId("setup").hidden = true;
  stage.hidden = false;
  render(byId("display"), id);
  tick();
  history.replaceState(null, "", "#" + id);
  stage.focus();
  acquireLock();
}

function exit() {
  showHud(false);
  stage.hidden = true;
  byId("display").replaceChildren();
  byId("setup").hidden = false;
  history.replaceState(null, "", location.pathname + location.search);
  lock?.release().catch(() => {});
  lock = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  byId("start").focus();
}

let keepShowing = false;
async function fullscreen() {
  keepShowing = Boolean(document.fullscreenElement);
  try {
    if (keepShowing) await document.exitFullscreen();
    else await stage.requestFullscreen();
  } catch {
    keepShowing = false;
  }
}

document.onfullscreenchange = () => {
  byId("full").textContent = document.fullscreenElement ? "退出全螢幕" : "全螢幕";
  // 瀏覽器可能攔下 Esc，只有主動切回視窗才保留畫面。
  if (!stage.hidden && !document.fullscreenElement && !keepShowing) exit();
  keepShowing = false;
};

byId("start").onclick = () => {
  show(settings.screen);
  showHud(false);
  fullscreen();
};

function act({ type, index }) {
  const current = SCREENS.findIndex(item => item.id === settings.screen);
  switch (type) {
    case "show": show(SCREENS[index].id); break;
    case "next": show(SCREENS[(current + 1) % SCREENS.length].id); break;
    case "prev": show(SCREENS.at(current - 1).id); break;
    case "fullscreen": fullscreen(); break;
    case "toggleHud": showHud(hud.hidden); break;
    case "exit": exit(); break;
  }
}

hud.onclick = event => {
  const type = event.target.dataset.action;
  if (!type) return;
  act({ type });
  if (!stage.hidden && event.detail) stage.focus();
};
document.onkeydown = event => {
  if (stage.hidden || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (event.key === " " && event.target.closest("button")) return;
  const action = keyToAction(event.key);
  if (!action) return;
  event.preventDefault();
  if (event.repeat && ["fullscreen", "toggleHud"].includes(action.type)) return;
  act(action);
};

document.onvisibilitychange = () => {
  if (!document.hidden) {
    tick();
    acquireLock();
  }
};

function followHash() {
  const id = screenFromHash(location.hash);
  if (id) {
    show(id);
    showHud(false);
  } else if (!stage.hidden) exit();
}
window.onhashchange = followHash;

async function checkOffline() {
  const status = byId("offline");
  if (!navigator.serviceWorker || !window.MessageChannel) {
    status.textContent = "這個瀏覽器不支援";
    return;
  }
  try {
    await navigator.serviceWorker.register("sw.js");
    const { active } = await navigator.serviceWorker.ready;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => {
      port1.close();
      const ready = data?.ready === true;
      status.textContent = ready ? "可離線使用" : "準備中";
      if (!ready) setTimeout(checkOffline, 15000);
    };
    active.postMessage({ type: "offline-status" }, [port2]);
  } catch {
    status.textContent = "準備中";
  }
}

// 過期超過一小時的倒數是上次留下的，不要隔天還顯示「馬上開始」。
if (settings.countdownTo !== null && Date.now() - settings.countdownTo > 3600000) settings.countdownTo = null;
select(settings.screen);
setTarget(settings.countdownTo);
followHash();
setInterval(tick, 1000);
window.addEventListener("online", checkOffline);
checkOffline();
