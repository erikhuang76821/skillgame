# N8 包體與 Draw Call 實測（sim v4、美術 v2，2026-12-02）

門檻以 `knowledge-base/index/rules.json` 為準；下表「門檻」欄是量測當時腳本印出的值。

| 項目 | 實測 | 門檻 |
|---|---|---|
| 包體 | `npm run build && npm run size`：dist 原始 621.3 KB（gzip 192.8 KB） | `RULE-BUNDLE-SIZE`：腳本印出目標 8192.0 KB、硬上限 10240.0 KB |
| Draw Call：開始畫面 | 1 | `RULE-DRAWCALL-2D` |
| Draw Call：瞄準中（含預覽線） | 1 | 同上 |
| Draw Call：一整局逐幀峰值（特效高） | 1（2,150 幀全部是 1：全清的一局 19 發，加上每發都落空、壓線結束的一局 9 發） | 同上 |
| Draw Call：結算畫面 | 1 | 同上 |
| 同時存在的特效圖塊峰值 | 118（上限 `FEEL.fxMax`） | — |
| 一發最多打碎 | 11 塊（這一局） | — |
| 執行期 CDN | 沒有。size-check 通過；單檔內出現的網址只有 PixiJS、GSAP 的說明字串與 W3C 命名空間，不會被載入 | `RULE-NO-RUNTIME-CDN` |
| 上架單檔 | `release/refract.zip` 191.3 KB，內含一個 `index.html`（629.3 KB），沒有其他檔案 | 上架規範：單檔 zip |
| `file://` 開啟 | 無頭 Edge 以 `file://` 開 `dist-zip/index.html`：canvas 建立、開始畫面出現 | 上架規範：離線可開 |

## 量法

- **Draw Call**：dev 版（`?seed=4242`），在 WebGL context 上包住 `drawElements`／`drawArrays`（含 instanced），每次 `app.render()` 計一幀。左上角的 DC 顯示每 250 ms 取樣一次，會漏掉峰值，所以不用它。
- Draw Call 與特效峰值在 sim v4（第 5 段 30 塊、反彈上限 3）重量過。
- 2026-12-02 的介面修改（長螢幕上下的背景延伸兩片、鏡面板改尺寸、預警時晶塊縮放）之後重跑逐幀：畫面 375 × 812（延伸片在畫面內），兩局共 2,150 幀全部是 1，特效峰值 118。第二局每發都往正上方射，用來涵蓋預警與壓線結束的畫面。延伸片取自背景同一張貼圖，鏡面與晶塊仍是同一張 atlas。
- **一整局**：每一發選「這一發打碎最多」的角度（特效最多的情況），把那一發的 GSAP timeline 暫停後以 1/60 秒逐格推進，每格更新特效池並計數；19 發打完全部 5 段（2280 分）。
- **單檔**：`npx vite build -c vite.zip.config.js && node scripts/singlefile.mjs`。沒有加進 `package.json` 的 scripts，因為改 `package.json` 會讓 N3 需要重驗；N10 前若要加，一併重驗。

## 為什麼只有 1

- 背景一張貼圖、atlas 一張貼圖，Pixi 8 一批最多 16 張，兩張在同一批。
- 晶塊（落影、身體、表情、鏡面）、底線、預覽線、光束三層、特效、發射器全部是同一張 atlas 的 Sprite，全部一般疊色。
- 沒有 filter、mask、Graphics、blend mode 切換；分數、按鈕、跳字、印章、面板都是 DOM。

## 包體組成

| 部分 | 大小 |
|---|---|
| 圖檔、音檔 | 0（全部程式繪製與合成） |
| 程式（PixiJS、GSAP、遊戲） | 621.3 KB，其中遊戲本身的進入點約 122 KB，其餘是 PixiJS 的渲染器分塊 |

## 沒有量到的

- 實機（手機）的幀率與記憶體：只在桌機瀏覽器量過。
- 背景貼圖是 720 × 1280 整張（解析度上限 2 倍時由 Pixi 上傳一次）；低階機的貼圖記憶體沒有量。

本頁的實測已回寫 `gdd/10_tech_constraints.md`（2026-12-01，隨規格 v3 一起）。
