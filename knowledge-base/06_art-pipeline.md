---
id: KB-art-pipeline
kind: method
topic: [art]
genre: ["*"]
reviewedAt: 2026-10-21
---
# 06 美術管線 — AI 生圖到遊戲 sprite

> 來源：[SwarmDuel/docs/asset_pipeline.md](../SwarmDuel/docs/asset_pipeline.md)、`SwarmDuel/tools/*.py|sh`、`SwarmDuel/art/prompts/`、`SwarmDuel/game/src/render/spriteContract.js`
> 外部依賴：`codex-image` skill（`~/.claude/skills/`）、`pokesurvivor-asset-dev` skill（**位於 `~/.codex/skills/`，不在 repo 內**，提供 `sprite_sheet.py`）

## 1. Sprite 契約（8 方向角色）
<!-- card: KB-art-pipeline.sprite-contract; artStyle=pixel -->

| 項目 | 規格 |
|---|---|
| Sheet | 欄 = 影格；列 = 8 方向固定順序 `down, down_right, right, up_right, up, up_left, left, down_left` |
| Metadata | 每個動畫各一份 `{w,h,n,r,d,ax,ay}`；`d` 以 1/60 s tick 計 |
| 錨點 | `(ax, ay)` = 腳底；Pixi `anchor = (ax/w, ay/h)` |
| 縮放 | 美術 1 px = 世界 2 單位；最近鄰；`roundPixels` |
| 深度 | 非平面物件依腳底 Y 排序（`zIndex = feetY`） |
| 繪製順序 | ground → 地面效果/拾取 → Y 排序角色 → 投射物 → 天氣/覆蓋 → HUD |
| 陰影 / 閃光 / 光暈 | 不畫進 sprite，由程式繪製 |

## 2. 生圖流程（v1.0，可重跑）
<!-- card: KB-art-pipeline.generation -->

1. **身分參考圖**：一張圖畫同一角色正 / 側 / 背三姿勢（`art/prompts/hero_*.txt`）。
2. **動畫 prompt 產生**：`python tools/anim_prompts.py` → 每個「角色 × 動作 × 方向」一份；一張圖畫同方向 n 格橫排；附圖 ①身分圖 ②最近姿勢 ③該方向已驗收的 Idle（角色有 Idle 才附）。
3. **生成**：`tools/gen_anim.sh <name> <Anim> <dir> <take>` → `codex exec --sandbox read-only < prompt`，從 log 抓 `session id:`，由 `~/.codex/generated_images/{sid}/` 複製。
4. **版本紀錄**：生成一律走 `tools/gen_anim.sh` / `tools/gen_image.sh`，生成前把 prompt 凍結到 `art/prompts/_history/`；`python tools/prompt_ledger.py` 產生 `art/prompts/PROMPT_LOG.md`（產出 ↔ prompt 快照 ↔ 是否採用 ↔ 現行 prompt 是否已改）。
5. **人工驗收**：身分一致、真 alpha、無文字、方向正確；拒絕而非掩蓋走樣（保留 take 紀錄）。
6. **機械縮圖打包**：`python tools/anim_frames.py` — 依透明欄切格 → 同條同縮放比、共用地面線 → 上半身 alpha 重心對齊 → **Lanczos 縮小 + 硬映射角色共用調色盤**（不抖色）→ alpha 二值化 → 加 1 px 外輪廓 → `sprite_sheet.py pack/validate --require-eight`。
7. 只生 5 方向，`up_left / left / down_left` 水平鏡像。
8. `tools/anim_preview.py` 輸出 6× 總覽做 QA。

**Prompt 風格鎖定段落**（所有資產共用）：16-bit 像素、1 px 深色輪廓、每材質 3 色、左上光源、≤ 16 色、TRUE LOW-RESOLUTION 方塊像素、真透明背景、無文字 / 地面 / 陰影、不得使用既有 IP。

## 3. 踩過的坑
<!-- card: KB-art-pipeline.pitfalls; kind=lesson -->

| 坑 | 解法 |
|---|---|
| prompt 要求 Codex 存檔 → Windows 沙箱靜默失敗 | prompt 只說「生成，不要寫檔」，由 session id 目錄複製 |
| 大身分圖直接縮到 32×40 → 輪廓消失、眼睛糊 | 改「真低解析度」生成 + 縮圖後自動加輪廓 |
| 最近鄰 / 多數決取樣讓 1–2 px 眼睛消失 | Lanczos + 硬映射調色盤 |
| 斜後方向（up_right）容易轉成正背面 | prompt 明寫「看得到背 + 右側、右手臂」 |
| 配件（圍巾）換邊 | prompt 寫「與附圖 3 同側」 |

小角色臉部仍糊、或動作之間身分走樣時，另有一套外部做法可試：[22 §2–§3](22_agent-sprite-forge.md)（尺規重畫、每個動作一支影片；本 repo 未實測）。

## 4. 其他資產
<!-- card: KB-art-pipeline.other-assets -->

| 資產 | 做法 | 大小 |
|---|---|---|
| UI 圖示 | 生成 12 張 → 量化 64×64 → 單一 atlas | 44 KB |
| 主視覺 | 16:9 生成，直版 cover 裁切，WebP q78 寬 960 | 113 KB |
| 地面、拾取物、火焰、陰影 | Canvas / Graphics 程式產生 | 0 bytes |
| 字型 | 像素字型 woff2（Pixelify Sans 400/700） | 36 KB |

## 5. 授權
<!-- card: KB-art-pipeline.licensing; topic=art,legal -->

- 不使用不可商用素材（如 PokéSurvivor 原素材為 CC BY-NC），只沿用技術契約。
- AI 生成圖保留 prompt 與原圖可追溯；**商用前需法務確認 AI 生成內容權利與平台政策**。
- MIT 外部素材（例：[18 Pixel VFX Codex](18_pixel-vfx-codex.md) 匯出的特效 sprite 或改寫程式）可商用，但要在遊戲 credits / 第三方授權檔保留原 MIT 聲明，並在 `art/manifest.json` 記下來源。

## 6. 外部圖庫備案：Pixabay
<!-- card: KB-art-pipeline.stock-pixabay; topic=art,legal -->

> 定位：§2 生圖不合用（要寫實物件、要避開 AI 生成權利疑慮、趕時間）時的**快速備案**，不取代生圖管線。條款查證日 2026-11-25（Pixabay Terms 最後更新 2026-10-20），之後使用前重讀一次。

**授權**

| 項目 | 內容 |
|---|---|
| 商用 | 可，不必標示作者（Pixabay Content License） |
| 2019-01-09 以前發布 | CC0，限制更少（看素材頁「Published date」） |
| 禁止 | 原樣或只做縮放、裁切、調色就單獨散佈或販售（含打包成素材包）；商用含商標、品牌、可辨識人物的圖；用作我們的商標 |
| AI 生成 | 上傳者須勾選標記，但 API 無法篩除；有標記的圖照 §5「AI 生成圖」條款處理 |
| 第三方權利 | Pixabay 不擔保建築、品牌、人物已取得同意 → 標題或標籤帶車廠、品牌名的一律不用 |

**取得方式**（擇一，都要人工挑圖）

| 方式 | 合規 | 說明 |
|---|---|---|
| 人工在網站搜尋、下載 | ✅ | 篩「Illustrations / Vectors」；最上排「Sponsored」是 iStock 付費圖，不在授權內 |
| 官方 API（備案首選） | ✅ | 需免費帳號；key 在登入後的 `pixabay.com/api/docs/` 參數表顯示；存環境變數 `PIXABAY_API_KEY`，**不進 repo**。免費 key 下載上限 1280 px（像素圖夠用），原檔需另申請完整權限；結果須快取 24 小時、不得長期直連 Pixabay 圖片網址（本 repo 本來就打包進遊戲） |
| 助理代操作網站搜尋 | ⚠️ 灰色 | 條款第 8 條禁止未經授權的程式或機器人自動收集；僅限針對單一需求的少量搜尋，大量撈取一律禁止 |

**能拿到什麼**（2026-11-25 以「汽車」驗證，7 組關鍵字）

- 像素風素材少且零散：單張圖示（卡車、加油站、時速表、紅綠燈），多為 PNG 去背，原檔被放大到 3000–5000 px，最近鄰縮回原格即可。
- 成套素材（道路地磚、多台車、多方向 sprite）只在 iStock 付費區，免費區沒有。
- 2016–2017 的俯視賽車向量圖（CC0、去背）可當角色底稿，需走 §2 第 6 步的量化與加輪廓流程轉成像素風。
- 結論：適合 UI 圖示、道具、背景參考；角色與動畫仍走 §2。

**採用流程**

1. 依需求搜尋，列候選：素材頁網址、發布日、尺寸、格式、是否標 AI 生成、圖中有無品牌。
2. 人工選定後下載原檔到 `<Game>/art/raw/`。
3. 照遊戲調色盤量化、切片、打包（§2 第 6 步）。
4. 在 `art/manifest.json` 登記來源網址、作者、授權類型（CC0 / Pixabay License）、發布日、AI 標記。

## 7. 全程式繪製：開機時畫進貼圖（0 張圖檔）
<!-- card: KB-art-pipeline.procedural-bake; artStyle=procedural; renderer=2d; topic=art,budget; kind=method -->

做法卡，案例來自折光 Refract（2026-12-02）。

- **適用**：圖形是幾何形狀、能重複使用、能靠上色與縮放變化的 2D 畫面。**不適用**：需要手繪質感、角色動畫或大量不重複圖案的題材，照 §1–§2 的生圖流程。
- **做法**：
  1. 開機時用 Canvas 2D 把所有圖塊畫到一張小 atlas，另畫一張背景，各包成一張貼圖。沒有圖檔，但執行期仍然有貼圖，記憶體要算。
  2. 淺色圖塊用 `tint` 上色，同一個形狀出多種顏色；不同狀態用縮放、旋轉、疊圖塊，不另畫。
  3. 會變色或會動的東西（警示線、光束）不要畫進背景。
  4. 全部用一般疊色、不用 filter、不穿插 Graphics，才會留在同一批。
  5. 另做一頁預覽，用同一份繪製程式排出示意畫面，美術審查看這一頁。
- **案例值**（折光；量測條件：375 × 812、兩局共 2,150 幀、高特效）：Draw Call 全程 1，建置後 621 KB。這是這一款的結果，不是標準；門檻看 `RULE-DRAWCALL-2D`、`RULE-BUNDLE-SIZE`。
- **限制**：畫風受限於程式畫得出來的形狀；低階機的貼圖記憶體與開機繪製時間，折光沒有量。
- 來源：`RicoShard/art/art_spec.md`、`RicoShard/docs/n8_budget.md`。
