# 10 技術限制

> 技術規範：`lite-skillgame-stack` skill；[04_tech-stack](../../knowledge-base/04_tech-stack.md)。門檻以 `knowledge-base/index/rules.json` 為準，本作**目前無覆寫**（不建 `config/rules.overrides.json`）。
> 上架規範：只用 PixiJS／GSAP、直版觸控可玩、單機離線、單檔 zip 可用 file:// 開啟、不連外部網址。

| 項目 | 做法 |
|---|---|
| 渲染 | PixiJS 8，2D。不用 three／ogl |
| 美術 | 全部程式繪製，0 張圖檔：晶塊、鏡面、光束、落影、圓光、星芒等 15 個圖塊在開機時用 Canvas 2D 畫到一張 256 × 256 的 atlas，背景另畫一張（[art/art_spec.md](../art/art_spec.md)） |
| Draw Call | `RULE-DRAWCALL-2D`。N8 實測 1：背景與 atlas 兩張貼圖在同一批，全部是一般疊色的 Sprite（[docs/n8_budget.md](../docs/n8_budget.md)） |
| 光束 | 用 atlas 內的線段 sprite 拉伸拼出折線，不用每幀重畫的 `Graphics`（會打斷合批）；寬柔光、橘色外帶、淺黃核心三層都是一般疊色（底色是淺色，加亮會糊掉），不用 filter |
| Filter | 不用 Pixi filter（`RULE-FX-FILTER` 的預設允許，本作不需要） |
| UI | HTML/CSS 疊在 canvas 上：分數、段數、本段剩餘發數、◀ ▶ 微調鈕、開始畫面的計分說明、結算面板 |
| 畫面比例 | 直版。世界固定 720×1280，等比縮放置中；多出的螢幕只顯示背景 |
| sim | 純回合制：沒有 tick，`maxTicks` = 0，一發在 `choose()` 內算完。整數子像素、方向查表、交點用整數乘除；無 `Math.random`／`Date`／DOM（`RULE-SIM-PURITY`） |
| 輸入紀錄 | 只有選擇清單：最多 50 個角度索引（`maxChoices` = 50）；結束時本機重播驗證 |
| 主迴圈 | 範本的固定步長迴圈只留給畫面動畫用；sim 不靠它推進。光束動畫回放 `choose()` 產生的事件 |
| 範本改寫範圍 | 改寫 `sim/sim.js`、`main.js`、`tools/strategies.mjs`、`tools/humanBots.mjs`、`tools/playtest.mjs`（範本是 tick 驅動，本作改成逐發）；**不改** `sim/core/`、`test/core.test.mjs`、`tools/lib/`。用不到的 `core/physics.js`（圓形剛體）、地形模組、`examples/` 不引用 |
| 實體上限 | 晶塊同時 ≤ 30（第 5 段）；一發的軌跡最多 4 段直線（3 次反彈；穿過晶塊不分段）；粒子上限在 N7 定 |
| 音效 | Web Audio 程式合成，0 個音檔；首次手勢解鎖 |
| 單機 | 不連線、不做線上排行榜、不做雲端存檔；最佳紀錄存 `localStorage` |
| 包體 | `RULE-BUNDLE-SIZE`。N8 實測 dist 618.5 KB，沒有圖檔與音檔 |
| 上架打包 | `npx vite build -c vite.zip.config.js && node scripts/singlefile.mjs`：產出 `release/refract.zip`，內含一個 `index.html`，程式與樣式內嵌（做法沿用 LanternHold 的 `scripts/singlefile.mjs`）。N8 實測 190.3 KB，`file://` 可開 |
| 資源載入 | 不從 CDN 載入任何東西（`RULE-NO-RUNTIME-CDN`） |
| 降級 | `prefers-reduced-motion` 與遊戲內「降低特效」：不震動、不閃白、粒子減量、光束不做逐段動畫；資訊（鏡面、預覽線、底線預警）不變 |
