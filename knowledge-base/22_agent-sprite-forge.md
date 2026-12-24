---
id: KB-agent-sprite-forge
kind: research
topic: [art]
genre: ["*"]
reviewedAt: 2026-12-24
---
# 22 外部工具：Agent Sprite Forge（AI 生圖／影片 → 遊戲 sprite 的 skill 組）

> 來源：[0x0funky/agent-sprite-forge](https://github.com/0x0funky/agent-sprite-forge) v1.0.0（2026-12-24，commit `5375f7d`）。讀了 `README.zh-TW.md`、`CHANGELOG.md`（開頭）、`docs/known-limitations.md`、`THIRD_PARTY_NOTICES.md`、`generate2dsprite` 與 `video2dsprite` 的 `SKILL.md`、`pixel-looks.md`、`runtime-integration.md`、`own-look.md`（前段）。**沒有安裝、沒有執行**；文中數字都是作者自己的量測，本 repo 未重現。
> 與其他頁的關係：我們自己的生圖管線在 [06](06_art-pipeline.md)；程式特效在 [18](18_pixel-vfx-codex.md)、[19](19_vfx-spec-templates.md)；資產登錄在 [10](10_asset-library.md)。本頁**不定門檻**；做法尚未在本 repo 驗證，所以卡片全部標 `research`，不排擠 [06](06_art-pipeline.md) 已驗證的方法，實測後再升為 `method`。

## 1. 它是什麼
<!-- card: KB-agent-sprite-forge.overview; topic=art,process -->

給 Claude Code、Codex、Grok、Antigravity 用的一組 skill（MIT）。模型負責畫，確定性的 Python 工具負責去背、對位、挑循環、縮圖、檢查與打包。

| skill | 做什麼 | 對本 repo |
|---|---|---|
| `generate2dsprite` | 角色原畫、姿勢、道具、圖示、特效 sheet | **可用** |
| `video2dsprite` | 一張核准原畫 → 每個動作一支圖生影片 → 去背對位後的影格 | **可用**，但要有影片路徑（見 §5） |
| `generate2dmedia` | 統一的生圖／生影片入口：API key → 本機已登入的 Codex、Antigravity、Grok CLI | 前兩者的依賴 |
| `generate2dmap` | 分層地圖、tiles、視差；v1.0 起可做俯視地圖、橫向捲軸、HD-2D 戰鬥的可玩網頁 | 只取圖，不取網頁（見 §5） |
| `codeart2d` | 程式繪製的 sprite、骨架、特效；作者定位為最後手段 | 用不到，照 [06 §7](06_art-pipeline.md) |

需要 Python 3.10+、numpy、Pillow、scipy；影片流程另需 ffmpeg 5.1+。每張圖與每支影片都記在 `.forge/ledger.jsonl`（路徑、預估金額、sha256）。

## 2. 像素角色：尺規重畫，再讀回格線
<!-- card: KB-agent-sprite-forge.pixel-ruler; topic=art -->

作者的核心觀察：**生圖模型畫不出真正的像素**，方塊大小不一、一格混多色；直接縮小則邊緣糊、小眼睛消失。這和 [06 §3](06_art-pipeline.md) 踩過的坑一致，解法不同：我們是 Lanczos 縮小＋硬映射調色盤，它是讓模型在尺規旁重畫一次再逐格讀回。

1. **設計圖**：先核准一張平塗、無線稿的角色原畫。
2. **尺規**：不用生成，把原畫縮到規劃高度（遊戲畫面高 × 角色佔比）。整組角色的尺規先排在同一條地平線上確認身高，這一步不花錢。
3. **重畫**：一張 1536×1024 的圖，左邊放尺規、右邊留空，附原畫當第二張參考；提示詞只要求「在右邊空白處加上第二個人物」，同格線、同高、眼睛用整格像素。不要寫成「再畫一次同一個角色」，模型會連尺規糊掉的地方一起照抄。
4. **讀回**：用左邊尺規校出格子大小，右邊每格取一個顏色，限色，描邊依規則封起來。

之後的姿勢、側面、背面都從這張母圖出發，和母圖畫在同一張圖裡，或寫明「唯一的改變是……」，只取有變的格子。單獨另畫一張的姿勢，身高與頭型會跑掉。

作者量測（弓箭手，80 px）：直接縮小 1,419 色；模型直接畫的像素圖 38% 的格子不只一色；讀回後 48 色、每格一色。小於約 28 列的角色要另做頭身比更矮的設計圖，否則眼睛會不見。

## 3. 動作：一張原畫，每個動作一支影片
<!-- card: KB-agent-sprite-forge.video-motion; topic=art -->

- **角色動畫不切 sheet**。同一張原畫為每個動作各生成一支圖生影片，身體尺度一律取自原畫的站姿。sheet 只用在特效、圖示、道具。
- **每個步驟都有把關**：腳、身分、縮放、轉身、出框、多餘物件、結束姿勢等，不合格就帶修正條款重拍，最多 3 次。數字只找得出症狀，動作與身分仍要用眼睛看。
- **循環靠量測挑**；單次動作要重新計時，因為影片模型會把快攻拍成慢動作（作者例：4.1 秒剪成 0.7 秒並釘住命中點）。
- **像素角色的待機不需要影片**：上半身往下一格、再回來，兩張圖就有呼吸感，臉不會被重畫。
- **攻擊最快的幾格會破**（臉糊、武器斷、多出白弧）。只把破掉的格子交給生圖模型重畫，其餘保留；作者的例子是 12 張中 4 張。這個做法作者只在一個 80 px 角色的一次攻擊上走完，走路與待機沒試過。

## 4. 先定畫風：抽籤，不要用第一個想法
<!-- card: KB-agent-sprite-forge.own-look; topic=art,theme -->

作者測過：三個全新的 agent 拿到同一句話，做出的三個場景有兩個像同一款遊戲；改成抽籤後三個完全不同。適用於作者只給一句提詞、其餘要 agent 自己補的情況。

1. 作者講過的一律照做，不進抽籤。
2. 沒講的分四張清單，各列 12 個真的願意採用的選項：這地方為什麼存在、由哪兩三種材料構成、今天正在發生什麼、什麼季節時辰與光源。
3. 用程式隨機各抽一個，組成三個場景給作者選；抽到就用，不重抽到熟悉的為止。
4. 同一個小場景用三、四種差很遠的畫法各畫一張，作者挑一種，之後每張圖都跟它。
5. 指南與提示詞裡**不要放範例句**：模型會把範例的物件、顏色、句子搬進每一款。這點對我們的提示詞模板（[10](10_asset-library.md)）同樣成立。

題材禁忌仍以 [07](07_themes-and-liveops.md) 與 `RULE-ART-TW-TABOO` 為準。

## 5. 用在本 repo 的限制
<!-- card: KB-agent-sprite-forge.limits; topic=art,budget,tech -->

| 項目 | 限制 | 我們的做法 |
|---|---|---|
| 可玩網頁 | 作者的成品是 14–21 MB 的單一 HTML，自帶 WebGL 2 渲染器 | 超過 `RULE-BUNDLE-SIZE`，也不在技術棧白名單。只取圖，遊戲仍用 PixiJS 寫 |
| 影片輸出 | 另有 WebM、packed MP4 格式 | 不用。取 PNG atlas；影格數直接吃包體，先定每個動作幾格再生成 |
| 匯入 PixiJS | 有 Aseprite JSON atlas 匯出，但作者只驗到檔案解析層級 | 第一次使用要實際載入驗證，並轉成 [06 §1](06_art-pipeline.md) 的 sprite 契約 |
| 影片路徑 | Codex 與 Antigravity 只能生圖；影片要 Grok CLI 或 API key。開發機已裝 `grok`、`codex`、`agy`、ffmpeg（2026-12-24；登入狀態未查） | 沒有影片路徑時，只用 §2 的母圖與姿勢，動作照 [06 §2](06_art-pipeline.md) |
| 頓幀 | 它的整合指南建議命中時凍結 sim 時鐘 | **不採用**：頓幀只在表現層（[18 §6](18_pixel-vfx-codex.md)、`RULE-SIM-PURITY`） |
| 對位 | 影格共用固定畫布與根點，不逐格貼齊透明邊界 | 可直接沿用；跳躍與後座的位移才不會被抹掉 |
| 走路 | 以實際移動距離推進影格，被擋住就停 | 可直接沿用，腳不會滑；只在 render 層做 |
| 平台 | 作者只在 Windows 11 開發與量測 | 與我們相同 |

## 6. 採用方式與待驗證
<!-- card: KB-agent-sprite-forge.adoption; topic=art,process -->

**什麼時候用**：需要動作多、要跨動作維持同一張臉的角色時。幾何圖形的遊戲照 [06 §7](06_art-pipeline.md)，特效照 [18](18_pixel-vfx-codex.md)、[19](19_vfx-spec-templates.md)，都不需要它。

1. 在 N6 美術節點使用，產出放 `<Game>/art/`，採用的影格才進 `game/src/assets/`。
2. 每張採用的圖在 `art/manifest.json` 登記：工具版本、路徑（哪個 CLI 或 API）、提示詞、參考圖、sha256。
3. 走它的 pixelfx 特效路徑時，隨圖保留它產生的 `CREDITS.txt`。
4. 打包後跑 `RULE-BUNDLE-SIZE`、`RULE-DRAWCALL-2D`。

**待驗證**（做過再回填）：

- 用同一個角色比較 §2 的尺規重畫與我們現行的 Lanczos 管線：臉、輪廓、色數、重生次數、耗時。
- 一個角色一整套動作的實際影格數與 atlas 大小。
- Aseprite JSON 載入 PixiJS 8 是否正確。
