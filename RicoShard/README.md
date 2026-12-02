# 折光 Refract（代號 RicoShard）

物理瞄準類單機 skill game：拖曳瞄準、放手射出一顆球，靠牆面反彈打碎晶塊；每射一發盤面下壓一列，晶塊壓到底線就結算。美術與音效全部程式產生，0 張圖檔、0 個音檔。

- **玩法**：一發一個決定（射出角度）。晶塊帶護甲面，只能從沒有護甲的那幾面打碎，所以要算反彈路線，直射多半打不到。
- **技巧軸**：瞄準（角度精度）、規劃（這一發打哪裡、留什麼給下一發）。
- **局長**：固定 5 段，約 2–3 分鐘；同種子所有人同一套盤面與下壓順序。難度只升不降。
- **操作**：手機單指拖曳瞄準、放手發射；電腦用滑鼠。直版。
- **題目來源**：原創。品類配方用知識庫 [12 §2 確定性物理](../knowledge-base/12_genre-recipes.md) 與範本的 `examples/billiards`。不沿用任何既有遊戲的名稱、關卡、美術或音效。
- **上架形式**：單機離線、單檔 zip（`index.html` 可用 file:// 開啟）、PixiJS + GSAP。

狀態：**N0 立項**（2026-11-30），等人工核准。流程狀態：`node shared/tools/loop.mjs status RicoShard`。

以上的玩法數值（段數、局長、護甲規則）是立項時的方向，定案在 N2 的 `gdd/05_game_spec.md`。

## 名稱與題材

**折光 Refract**（2026-11-30 核准）：一道光在鏡面間反彈，打碎稜晶；晶塊的護甲面畫成鏡面。落選候選：迴音礦坑、星屑反彈。

題材不用彈珠台、柏青哥、釘板、落球槽的外觀（見下方檢核第 2 條）。上架前要再查名稱是否與既有作品或 Google Play 上的 App 重複。

## 立項檢核（RULE-LEGAL-EXCLUDE-CHANCE）

依 [knowledge-base/02_market-and-legal.md §4](../knowledge-base/02_market-and-legal.md) 排除標準逐條檢核：

| # | 排除標準 | 本作 | 結論 |
|---|---|---|---|
| 1 | 結果主要由機率或營運商設定決定 | 種子只決定盤面（晶塊位置、護甲面、每段新增的列），同一題每個人相同。球的軌跡完全由玩家給的角度與確定性物理決定：不擲骰、無暴擊、無機率掉落、無動態難度。盤面生成只收「至少有一條可行反彈線」的題目，不發出靠運氣才打得到的盤面。分數只來自打碎的晶塊與剩餘發數 | 不落入 |
| 2 | 傳統博弈形式（老虎機、撲克、麻將、牌戲） | 不是牌戲或機台。球類反彈玩法在外觀上最接近的風險是鋼珠機／柏青哥（台灣電子遊戲場業管理條例的「鋼珠」分類；北卡 entertaining display 以外觀認定）。本作的球由玩家決定角度後才射出，沒有落球槽、釘板、中獎口、派彩或代幣；題材、用語、介面一律不用賭場語彙與視覺 | 不落入 |

其他立項確認：

- **三個問題**（[01 §1](../knowledge-base/01_skill-integrity.md)）：玩家控制不了又影響分數的只有盤面，用同種子與可行性篩選處理；所有人條件相同；確定性 sim 加輸入紀錄可重播驗分。
- **精髓七條**（[01 §2](../knowledge-base/01_skill-integrity.md)）：逐條答案寫在 N2 的 `gdd/05 §10`。本作沒有局外養成、沒有付費或看廣告影響分數的設計、沒有續關。
- **去隨機化**（[01 §3](../knowledge-base/01_skill-integrity.md)）：出題用 `rng(seed, stream, i)` 依事件序號取值；細節在 N1 的 `gdd/03`。
- **市場定位**（[02 §1、§5](../knowledge-base/02_market-and-legal.md)）：局長落在北美 1–5 分鐘、台灣 2–5 分鐘的區間；單機、單人、同種子；計分可拆解、有上限。
- **參考遊戲**（[15](../knowledge-base/15_reference-games.md)）：兩款拆解遊戲違反三原則的做法（`Math.random`、可變 dt、局外加成乘分數）本作不採用。
- **授權**（[06 §5](../knowledge-base/06_art-pipeline.md)）：不使用外部素材。

## 立項時已知的風險（N2 寫進 gdd/11）

| 風險 | 處理節點 |
|---|---|
| 簡單策略（直射最近的晶塊）若與強策略太接近，技巧證據不成立 | N4 先量、N5 調護甲比例；過不了退回 N2 |
| 連鎖倍率會放大盤面運氣（[12 §2](../knowledge-base/12_genre-recipes.md) 撞球 v4 的實測） | N2 計分只用線性項 |
| 高手提早清盤，分數被天花板壓平（撞球 v7） | N2 晶塊數跟著發數配置 |
| 範本的 `main.js` 與 `playtest.mjs` 是 tick 驅動；「選擇＋tick」混合模式只在 core 測過，沒有真實遊戲用過 | N3–N5；需要改共用層時先確認範圍 |

## Profile

見 [game.profile.json](game.profile.json)：品類 `physics`、技巧軸 `aim` + `planning`、渲染 `2d`、美術 `procedural`、來源 `original`、有腳本進程（固定 5 段）、不帶音樂檔。全部是 `shared/index/facets.json` 既有的值，沒有新增詞彙。

## 已讀知識庫頁

| 節點 | 頁 |
|---|---|
| N0 立項 | [02_market-and-legal](../knowledge-base/02_market-and-legal.md)、[01_skill-integrity](../knowledge-base/01_skill-integrity.md)、[16_ad-funnel-games](../knowledge-base/16_ad-funnel-games.md)、[15_reference-games](../knowledge-base/15_reference-games.md)、[06_art-pipeline](../knowledge-base/06_art-pipeline.md)、[12_genre-recipes §2](../knowledge-base/12_genre-recipes.md)、[09_knowledge-gaps](../knowledge-base/09_knowledge-gaps.md)、[decisions/2026-11-11-generality-backlog](../knowledge-base/decisions/2026-11-11-generality-backlog.md) |
