<p align="center">
  <img src="assets/logo/logo-mark.svg" alt="亂入中 Breaking Doodles" width="84" />
</p>

<h1 align="center">亂入中 Breaking Doodles｜投影測試頁</h1>

<p align="center">
  給現場架設投影機的工作人員，全螢幕看五張測試畫面，也有大螢幕待機頁。<br />
  檢查投影有沒有<strong>切邊、變形、偏色或字太小</strong>。
</p>

<p align="center">
  <img alt="5 patterns" src="https://img.shields.io/badge/Patterns-5-40c2c2?style=flat-square" />
  <img alt="Vanilla JS" src="https://img.shields.io/badge/Frontend-ES_Modules-40c2c2?style=flat-square&logo=javascript&logoColor=white" />
  <img alt="No build" src="https://img.shields.io/badge/Build-not_needed-e35097?style=flat-square" />
  <img alt="GitHub Pages" src="https://img.shields.io/badge/GitHub_Pages-auto_deploy-2088FF?style=flat-square&logo=githubactions&logoColor=white" />
</p>

<p align="center">
  <a href="https://breaking-doodles.github.io/projector-test/"><strong>開啟投影測試頁</strong></a>　·　
  <a href="#能做什麼">能做什麼</a>　·　
  <a href="#快速開始">快速開始</a>　·　
  <a href="#專案結構">專案結構</a>　·　
  <a href="#維護">維護</a>
</p>

![投影測試頁首頁](docs/images/home.jpg)

| 邊界 | 顏色 | 文字 |
|:---:|:---:|:---:|
| <img src="docs/images/bounds.jpg" alt="邊界測試" width="280" /> | <img src="docs/images/colors.jpg" alt="顏色測試" width="280" /> | <img src="docs/images/text.jpg" alt="文字測試" width="280" /> |

---

## 能做什麼

| | 功能 | 說明 |
|---|---|---|
| 🔲 | **邊界** | 看四邊有沒有被切掉、正圓有沒有變橢圓，並顯示實際解析度 |
| 🎨 | **顏色** | 展覽六色加紅、綠、藍、黑、白，看有沒有偏色 |
| 🌗 | **灰階** | 11 階由黑到白，最暗或最亮兩階分不出來就調亮度、對比 |
| 🔤 | **文字** | 站到觀眾位置，看得清楚的最小一行就是可用的最小字 |
| 🏃 | **動態** | 看移動時有沒有延遲、撕裂或殘影，並顯示每秒畫格數 |
| 🟢 | **乖乖（彩蛋）** | 按 `0` 叫出隱藏畫面，保佑投影機不當機 |
| 🟢 | **404 彩蛋** | 在 404 頁點中間的「0」，它會變成乖乖，再被兩隻吉祥物吃掉。再點一次復原 |

## 大螢幕待機頁

整理中、即將開始、今日結束，或塗鴉牆和儀表板斷網時，切到 [standby.html](https://breaking-doodles.github.io/projector-test/standby.html)，大螢幕不會開天窗。

![大螢幕待機頁](docs/images/standby.jpg)

1. **先在公播電腦上連網打開一次**，等到顯示「可離線使用」，再加入書籤。之後斷網也能打開。
2. 選畫面，需要時改標題、說明或倒數時間。設定只存在這台電腦。
3. 按「開始顯示」。顯示時按 `1`–`3` 換畫面、`F` 全螢幕、`H` 控制列、`Esc` 回設定。

網址後面加 `#tidy`、`#soon`、`#closed` 可以直接打開整理中、即將開始、今日結束。程式不會自動偵測斷網，要手動切換。

## 運作方式

```mermaid
flowchart LR
  A[在投影機的電腦開啟] --> B[開始測試，進入全螢幕]
  B --> C[依序看五張畫面]
  C -->|有問題| D[調整投影機]
  D --> C
  C -->|都正常| E[按 Esc 離開]
```

## 操作

首頁會顯示目前視窗解析度。按「開始測試」從邊界開始，也可以直接點縮圖或按數字鍵 1–5。

| 按鍵 | 作用 |
|---|---|
| `←` `→` 或空白鍵 | 上一張、下一張 |
| `1`–`5` | 直接跳到那一張 |
| `0` | 顯示隱藏畫面「乖乖」（首頁與測試中皆可） |
| `F` | 切換全螢幕 |
| `H`，觸控長按 | 隱藏或顯示提示列 |
| `Esc` | 離開測試 |

點畫面左半邊或右半邊也能換頁，觸控可以左右滑。閒置 3 秒會隱藏游標，測試中會嘗試防止螢幕休眠。系統設定「減少動態」時，動態測試要按「播放」才會動。

---

## 快速開始

線上版直接開 https://breaking-doodles.github.io/projector-test/ 。要在自己電腦上改，需要 **Node.js 20 以上**，不用安裝套件。

```powershell
npm start    # 本機預覽，開啟 http://127.0.0.1:4188/projector-test/
npm test     # 執行檢查
```

---

## 專案結構

有 ★ 的是最常改的檔案。

```text
projector-test/
├── patterns.js          # ★ 色票、示範字、提示文字與計算
├── app.js               # 畫面繪製、全螢幕、按鍵與防休眠
├── year.js              # 頁尾年份自動顯示今年，從 doodle-brand 複製
├── standby.html         # 大螢幕待機頁；畫面在 standby.js、styles/standby.css
├── standby-core.js      # ★ 待機頁的預設文字與倒數計算
├── sw.js                # 離線快取；新增檔案或素材時，要加進預存清單
├── index.html           # 頁面，含連結分享用的 meta 標籤
├── 404.html             # 找不到頁面
├── styles/              # 樣式；色票在 tokens.css，字體在 fonts.css，共用在 kit.css，版面在 tool.css
├── assets/              # 從 doodle-brand 複製的素材，不要直接改
├── fonts/               # 字型與授權
├── tests/               # 自動檢查
├── tools/preview.mjs    # 本機預覽
└── docs/SPEC.md         # 規格
```


---

## 維護

> [!WARNING]
> 合併到 `main` 會直接更新線上。請先開分支，再發 Pull Request。

- 上線前執行 `npm run brand:check`，確認素材和 `doodle-brand` 一致（兩個專案要放在同一層）。不一致時 GitHub 不會部署。
- 每天 09:27 GitHub 會自動同步素材並上線。404 範本有變時要手動改。
- 開發規則在 [`AGENTS.md`](AGENTS.md)。

## 授權

字型 Sarasa Mono TC 與 GenSekiGothic TW 採 SIL Open Font License 1.1，授權檔在 `fonts/`。
