---
id: KB-store-submission
kind: principle
topic: [process]
genre: ["*"]
reviewedAt: 2026-12-24
---
# 23 上架規範：什麼能上架、怎麼打包、要準備哪些資料

> 來源：使用者提供的上架說明（2026-11-18）與大廳展示資料表單（2026-11-24）。字數、大小、圖片規格與可用函式庫的值只寫在 [`rules.json`](index/rules.json) 的 `RULE-STORE-*`，本頁只講理由與做法。
> 法規面的排除標準在 [02 §4](02_market-and-legal.md)；包體預算在 [04 §1](04_tech-stack.md)。

## 1. 題目與玩法要先符合的條件
<!-- card: KB-store-submission.format; topic=market,design,process; rules=RULE-STORE-FORMAT -->

這些條件在立項和寫規格時就要守住，做完才發現不符，多半要重做：

| 條件 | 對設計的影響 |
|---|---|
| 技巧決定勝負 | 骰子、抽卡、轉盤、刮刮樂不能決定結果；掉落與獎勵由來源固定，不擲骰（去隨機化見 [01](01_skill-integrity.md)） |
| 沒有金錢或獎品 | 不做內購、廣告、兌換；局內資源不畫成錢幣 |
| 手機觸控能玩完整局 | 每個操作都要有觸控做法；滑鼠是加分，不能是必要 |
| 直式或橫式擇一 | 開局前就定下來，寫進 `gdd/10` |
| 單機、離線 | 不做線上對戰、聊天、排行榜、雲端存檔；比較對象是自己的最佳紀錄或固定題目 |
| 只用 PixiJS（可搭 GSAP）或純 HTML5 | [04 §2](04_tech-stack.md) 白名單裡的 ogl、three、Spine、Howler 不在上架說明列出的範圍內。要用就先確認平台收不收，再寫覆寫理由 |

局外成長（永久裝備、天賦、帳號加成）會讓累積時間影響勝負，和「技巧決定勝負」衝突：提詞要求時先標出來問，不要直接做。

## 2. 打包：一個 zip，裡面只有一個 index.html
<!-- card: KB-store-submission.package; kind=method; topic=tech,budget; rules=RULE-STORE-PACKAGE -->

`npm run build:zip` → `<Game>/release/<Game>.zip`。平台會直接開啟 `index.html`（`file://`），所以程式、樣式、圖、音效、字型全部要在這個檔案裡。打包由 [shared/tools/store.mjs](../shared/tools/store.mjs) 做，遊戲資料夾不另存一份。

- **資源放 `src/assets/`**，用 `import` 或 `new URL('…', import.meta.url)` 引用，打包時會變成 data URI。放 `public/` 的檔案不會被內嵌，打包會直接失敗。
- **內嵌會變大**：data URI 比原檔大約三分之一，但 zip 會壓回一部分。大小以 zip 為準，另外 `npm run size` 仍檢查一般版本。
- **要離線開一次**：工具只認得常見的外部載入寫法。發布前把 zip 解開，斷網後雙擊 `index.html` 玩一局，看主控台有沒有錯誤。

## 3. 上架資料
<!-- card: KB-store-submission.listing; kind=method; topic=process; rules=RULE-STORE-LISTING -->

`node shared/tools/store.mjs init <Game>` 產生空白的 `docs/store_listing.md`，填完跑 `node shared/tools/store.mjs listing <Game>`。

| 項目 | 寫法 |
|---|---|
| 設計理念 | 一句話說這款在考驗什麼技巧 |
| 遊戲名稱 | 不能和大廳已發布的作品同名，也不能和 Google Play 上的 App 完全同名；系統會搜尋，同名會退回。查重結果與備用名稱寫在備註 |
| 簡短說明 | 一句話讓人想玩，顯示在大廳卡片上 |
| 玩法說明 | 怎麼玩、怎麼操作、怎樣算贏或結束，顯示在遊戲頁旁邊。每一句都要和 sim 規則相符 |
| 遊戲圖示 | 正方形 PNG，建議 512×512、保留透明度：之後上架 Google Play 可以直接沿用 |
| 封面圖 | 橫式，建議 1024×500 的 JPG 或沒有透明的 PNG，可以直接當 Google Play 主視覺 |

圖片放 `release/store/`，檔名以 `icon`、`cover` 開頭。畫面用遊戲實際的樣子，不要畫成遊戲裡沒有的內容。

文字寫好後還要過發布前的文字檢查（[08](08_production-workflow.md) 步驟 10b）；規則改版時，上架文字最容易忘了跟著改。
