# BladeOath 體驗評測（2026-12-02）

> 方法：[knowledge-base/21_experience-review](../../knowledge-base/21_experience-review.md)（樣本邊界 → 證據索引 → 診斷 → 問題卡 → 單旋鈕對照 → 決策）。
> 本報告只評測、不改遊戲程式。門檻一律引用 `rules.json` 的規則 ID 或「相對於對照組」。

## 0. 資訊價值門

- **要做的決定**：BladeOath v7 下一步先做什麼。核准人：使用者。
- **預設動作（不評測的話）**：照 `loop.mjs status`，N2–N9 全部「需重驗」，會直接重跑 N5 的技巧證據與試玩報告、送 N7 核准。
- **會改變動作的訊號**：出現要改規格（sim 規則或計分）的問題 → 先回 N2 改，再重驗；只有表現層問題 → 照預設走。
- **結果**：決定**有改變**。I001、I002 要先回 N2 改規格；否則 N5 會在有缺陷的版本上重新確認一次。

## 1. 樣本邊界

| 項目 | 內容 |
|---|---|
| 版本 | 工作目錄的 sim v7（`sim.js`、`strategies.mjs` 有未提交改動）；單元測試 95／95 通過 |
| 材料 | **E4**：`docs/playtest_report.md`（v7、30 種子、三種人性化 bot）。**E3**：本次事件流探針，種子同試玩報告（`hash32(2026, 9, i)`）：12 種子 × 5 種 bot（新手、一般、熟手、強策略、masher）逐事件統計；30 種子 × 強策略有無分岔技對照；12 種子終頭目多段招追蹤。**E1**：瀏覽器 800×600 實跑截圖 4 張（開始畫面、開局、戰區中 ×2）與 `index.html`／`hud.js`／`main.js` 原始碼 |
| 能判斷 | 分數由什麼構成、對技巧層級敏不敏感；逐招被打原因；空窗與輸入密度；哪些招被用到；畫面上有沒有錯的提示；文案與規格是否一致 |
| 不能判斷 | **真人的感受與行為**（`playtest-data/` 沒有任何真人紀錄，E5 = 0）；手感、頓幀、音效好不好（bot 量不到表現層）；觸控實機；枯井路線（bot 只走蠱林）；刀、槍流派 |
| 會改變結論的未知 | 真人會不會像 bot 一樣站著等敵人出手；真人看不看得完開始畫面；真人在終頭目第二階段會不會自己改用閃避 |

## 2. 證據索引

| id | 來源 | 事實 | 類型 | 信心 |
|---|---|---|---|---|
| E001 | playtest_report v7（30 種子） | 平均分：新手 11241、一般 11590、熟手 11638；打完率 93%／100%／100% | — | high |
| E002 | 探針（12 種子，全部打完） | 平均分：**新手 11776** > 強策略 11746 > 熟手 11576 > 一般 11538；最大差距 238 分（約 2%） | — | high |
| E003 | 探針 | 分數組成：頭目 7000（約 60%，打完就固定）；技巧分 新手 3708／一般 3190／熟手 3232／強 3315；時間分 1068／1348／1344／1431。每局被打實：新手 24.7 次、強策略 7.7 次 | — | high |
| E004 | 探針＋gdd/05 §6 | 技巧次數都遠低於上限（卸勁 27–33／60、完美閃避 12–15／60、斷招 20–25／30、處決 18–25／30）；新手比熟手多 5 次卸勁、3.6 次斷招、6 次處決，局長多 19 秒；被打實不扣分 | — | high |
| E005 | 探針（強策略，12 種子，墮仙第二階段） | 「刺・二／劍落・二／橫掃・二」共起手 48 次，玩家被打實 48 次；其中 33 次發生在**對同一招卸勁成功後 30 tick 內**（卸勁共 37 次）。第一階段同名單段招：起手 46 次、被打 5 次 | `failure_signal` | high |
| E006 | `sim.js:675–684, 857`；`hud.js` 開始畫面 | 卸勁成功 → 頓幀後自動出「反擊」（玩家離開 BLOCK 狀態）；多段招第二段隔 4 tick 落下。畫面與說明把白光標成「擋」 | `feedback_unreadable` | high |
| E007 | playtest_report v7 | 墮仙命中率 71%／80%／82%，主段落 93–97%；熟手只比一般高 2 個百分點 | `failure_signal` | high |
| E008 | 探針（強策略每局出招） | 一段 61.5、二段 31.1、反擊 31、疾刺 25.4、流光 7.4、點穴 7.3、破岳 4.5、三段 4.2、挑雲 3.3、回身斬 1.6、跳斬 0.8、衝刺突 0.5、迴旋斬 0.3、連環刺 0.3、墜星 0；回風、連星、劍幕 0 | `first_use` | high |
| E009 | 對照（30 種子，強策略，連段內的攻擊鍵拿掉方向） | 平均分 11733.0 → 11733.7；局長 275.5 → 276.4 秒；13 勝 10 敗 7 平。變體只把分岔技從 10.5 降到 7.9 次／局（走路接攻擊的挑雲拿不掉） | — | low（變體不乾淨） |
| E010 | `skill_evidence_report.md` 標頭；`loop.mjs status` | 技巧證據報告是 **v6**、第 4 批；sim 是 v7；N2–N9 皆「需重驗」 | — | high |
| E011 | 探針 | 戰區之間（鏡頭沒鎖）佔全局 28–31% 的 tick；每局 14 段，中位 5.5 秒。戰區內強 bot 有 31–33% 的 tick 送出空輸入（masher 2.5%） | `empty_window` | medium（輸入是 bot 的寫法） |
| E012 | 探針 | 第一次戰區鎖定 5.3 秒、敵人第一次起手 7.3 秒、第一次打中 7.4–7.7 秒、第一次擊倒 8.3–8.7 秒；第一次得分（處決或卸勁）10–40 秒 | `control_release` `loop_closure` | high |
| E013 | IMG_01 開始畫面（1024×768） | 說明 752 字；卡片內容高 893 px、可見 674 px，計分表與設定要捲動才看得到；「開始」固定在底部 | `overload` | high（事實）／玩家讀不讀 unsupported |
| E014 | IMG_03（約 tick 820）、IMG_04（tick 3262，`waveOn = 1`、兩隻敵人在畫面內） | 右緣紅色「前進 ▶」在戰區鎖定中仍顯示。`index.html:113–114` 的 `.beacon { display: flex }` 蓋掉 `main.js:108` 的 `n.hidden = true` | `feedback_unreadable` | high |
| E015 | `hud.js:209` 對 gdd/05 §5.13 第 3 條 | 劍塚面板寫「休息時小兵已在原處重生」；規格寫休息不會讓敵人復活 | `feedback_unreadable` | high |
| E016 | `hud.js:234–251`、`main.js:63` | 結算只有分項表與「再來一局」（同一題）；沒有最佳紀錄、與上次的差、換一題。N7 審查 #14 仍未處理 | — | high |
| E017 | 探針（masher） | 0／12 打完；每局倒下 7.3 次，全在蠱林（38 次）與屍傀將殿（51 次）；蠱林停留 276 秒 | `failure_signal` | high（bot）／真人 unsupported |
| E018 | IMG_04 | 起手時敵人頭上有 16 px「擋」字與腳下白框；本張與石燈重疊 | — | medium（單張） |

## 3. 診斷

### 四個問題

| 問題 | 判斷 | 證據 |
|---|---|---|
| 鉤子 | **過**。5 秒進戰區、8 秒內第一次擊倒。但開打前要先過 752 字說明 | E012、E013 |
| 循環 | **局內閉合**：打 → 修為 → 劍塚升級配點 → 下一關（每局 22–24 次選擇）。**局與局之間沒有閉合** | E016 |
| 承接 | **缺**。結算只有一個總分與分項，沒有可比的對象 | E016 |
| 高點 | 材料不支持（`peak` 要真人）。設計上的高點是卸勁、斷招、絕殺，都有回饋對應 | — |

### 刺激窗口

- **沒有主導感（分數層）**：只要打完，打得好壞分數差不到 2%，而且順序是反的（E002–E004）。這是本次最重要的發現。
- **不均**：前五關被打率低，終頭目第二階段幾乎每招都中，而且技巧幫不上忙（E005、E007）。
- 「刺激不足／過載／習慣化」：材料不支持，留給 N9。

### 落在哪個旋鈕（照固定順序）

1. 認知負荷：開始畫面過長（E013）；兩處提示是錯的（E014、E015）。
2. 回饋／耦合：白光「擋」在多段招上是錯的答案（E005、E006）。
3. 選擇頻率：分數不獎勵「打得好」（E002–E004）；v7 的分岔技目前看不出影響結果（E008、E009）。

## 4. 問題卡

```yaml
- id: I002
  priority: P0
  symptom: "墮仙第二階段的多段白光：照畫面提示卸勁成功，第二段仍然打中。強策略 48 次起手被打 48 次"
  evidence: [E005, E006, E007]
  rootCause: { text: "v7 的卸勁自動反擊讓玩家離開格擋狀態，多段招的後段落在反擊的起手上", status: supported }
  lever: coupling
  fix: "卸勁成功後，同一招剩下的段數對玩家失效（規格 §5.3 加一句，sim 對應）。只動這一條"
  landsAt: N2-spec → N4-sim → N5-tune
  validation:
    method: "同 30 種子、同一份 humanBots 與強策略，前後兩版"
    metric: "主：卸勁後 30 tick 內被同一招打實的次數。解釋用：墮仙段命中率、熟手與一般的差、打完率"
    pass: "主指標降到 0；熟手與一般在墮仙段的差距變大；RULE-SKILL-*、RULE-CURVE-* 不退步"
    stop: "一般玩家墮仙段命中率高於殿後迴廊（後段比前段好打）→ 回退，另開卡補壓力，不在同一次改"
  unsupportedBySample: false

- id: I001
  priority: P1
  symptom: "打完的局分數幾乎一樣，新手 bot 平均分反而最高；被打 25 次和被打 8 次分數沒有差別"
  evidence: [E001, E002, E003, E004]
  rootCause: { text: "技巧分算次數：敵人出手越多次、能拿的越多，打得慢反而有利；時間分每秒只值三分之一次卸勁；被打實沒有代價；頭目分佔六成且固定", status: supported }
  lever: choice-rate
  fix: "計分加一項『被打實的代價』（例如每個戰區無傷才給分，或每次被打實扣固定分）。數值由企劃在 N2 定，本卡不定"
  landsAt: N2-spec → N5-tune
  validation:
    method: "同 30 種子、同一份 humanBots；只改計分，sim 規則不動（所有局的輸入紀錄相同，只重算分數）"
    metric: "主：打完的局裡，平均分是否 新手 < 一般 < 熟手 ≤ 強策略。解釋用：各層級分差、理論最高分"
    pass: "順序成立且熟手與新手的分差大於對照組；RULE-SKILL-EVIDENCE、RULE-SKILL-NOT-LUCK、RULE-SKILL-BEATS-SIMPLE 不退步；理論最高分測試更新後仍過"
    stop: "簡單策略的分數比上升 → 回退"
  unsupportedBySample: false
  unknown: "有沒有『拖時間多卸勁』的刷分打法：沒有對應的 bot，材料不支持。驗證時加一條 staller 簡單策略一起看"

- id: I003
  priority: P1
  symptom: "戰區鎖定、敵人還在時，畫面右邊一直顯示紅色『前進 ▶』"
  evidence: [E014]
  rootCause: { text: ".beacon 的 display: flex 蓋掉 hidden 屬性，箭頭與劍塚名牌永遠不會隱藏", status: supported }
  lever: feedback
  fix: "index.html 加 .beacon[hidden] { display: none }"
  landsAt: N7-feel
  validation:
    method: "瀏覽器：waveOn = 1 時讀該元素的 computed display；清場後再讀一次"
    metric: "鎖定中是否隱藏"
    pass: "鎖定中 none、清場後出現並閃爍"
    stop: "—"
  unsupportedBySample: false

- id: I004
  priority: P1
  symptom: "v7 的主要內容（分岔技、衝刺串、跳斬、墜星）沒有任何有效證據：技巧證據還是 v6；強策略每局用不到 11 次分岔技，拿掉一部分分數不變"
  evidence: [E008, E009, E010]
  rootCause: { text: "一、報告過期（流程）。二、分岔技目前沒有『非用不可』的場面（假設）", status: hypothesis }
  lever: choice-rate
  fix: "先只做第一件：I001、I002 改完後重跑 evidence:confirm 與 playtest（RULE-REPORT-FRESH）。第二件不動，等對照結果"
  landsAt: N5-tune
  validation:
    method: "乾淨的對照：strategies 加一個『只用三段普攻、不出任何分岔與空中招』的強策略變體，同 30 種子"
    metric: "主：平均分差。解釋用：戰區清場時間、被打實次數"
    pass: "有分岔的版本分數與清場時間都優於沒有的（方向即可）"
    stop: "沒有差別 → 決定為『觀察』，問題回 N2：給分岔技一個需求（不是加招）"
  unsupportedBySample: true

- id: I005
  priority: P2
  symptom: "開始畫面 752 字，計分表要捲動才看得到"
  evidence: [E013]
  rootCause: { text: "操作表與招式串全放在開打前", status: hypothesis }
  lever: cognitive-load
  fix: "開始畫面只留三色規則與計分；鍵位與招式串移到暫停頁"
  landsAt: N7-feel
  validation:
    method: "N9 真人各兩局，訪談先問『剛才發生什麼』"
    metric: "第一次卸勁成功的時間；說不說得出三色的應對"
    pass: "不比對照組晚"
    stop: "更晚或說不出 → 回退"
  unsupportedBySample: true

- id: I006
  priority: P2
  symptom: "結算只有總分與『再來一局』，沒有可以比的東西"
  evidence: [E016]
  rootCause: { text: "沒有本機最佳紀錄與換題", status: supported }
  lever: feedback
  fix: "結算加一列『本題最佳與本次的差』；補 N7 審查 #14 的『換一題』"
  landsAt: N7-feel
  validation:
    method: "N9：看結算到再開一局的時間、會不會自己再玩"
    metric: "再開一局的比例"
    pass: "高於對照組"
    stop: "—"
  unsupportedBySample: true

- id: I007
  priority: P3
  symptom: "劍塚面板寫『休息時小兵已在原處重生』，與規格相反"
  evidence: [E015]
  rootCause: { text: "v4 的文案沒跟著 v5 改", status: supported }
  lever: cognitive-load
  fix: "改成『倒下會回到這裡，這一關重來』"
  landsAt: N7-feel
  validation: { method: "讀面板文字", metric: "與 §5.13 一致", pass: "一致", stop: "—" }
  unsupportedBySample: false

- id: I008
  priority: P2
  symptom: "強 bot 的打法是站著等敵人出手：戰區內三分之一的時間沒有輸入，加上走路，半局以上沒有操作"
  evidence: [E011, E004]
  rootCause: { text: "技巧分只來自對敵招的反應，主動進攻沒有分（與 I001 同源）", status: hypothesis }
  lever: choice-rate
  fix: "不單獨修。I001 定案後再量一次"
  landsAt: N9-human
  validation:
    method: "N9 真人紀錄重播，量戰區內空輸入比例"
    metric: "真人與 bot 的差"
    pass: "—（只觀察）"
    stop: "—"
  unsupportedBySample: true
```

順序：I002 → I003、I007（便宜、不動 sim）→ I001 → I004 → I005、I006 → I008。I001 與 I002 都動規格，**分兩次改、各自對照**，不要併在一起。

沒有開卡、留給 N9 的未知：masher 型的新手在蠱林與屍傀將殿反覆整關重來（E017，gdd/07 §6 第 1 點已列）；起手字樣被場景物件遮住的頻率（E018）。

## 5. 決策

| 卡 | 決定 | 理由 |
|---|---|---|
| I002、I003、I007 | 修（待核准） | 根因有證據，修法單一 |
| I001 | 修，數值待企劃定 | 根因有證據；怎麼計分是設計決定 |
| I004 | 流程部分照做；設計部分**觀察** | E009 的變體不乾淨，不能當結論 |
| I005、I006、I008 | **觀察** | 沒有真人樣本，只能給方向 |

## 6. 共用層候選（N11，要核准才寫；本次未動三庫）

| 教訓 | 適用品類 | 落點 | 狀態 |
|---|---|---|---|
| 試玩報告加一項檢查：只算打完的局，人性化 bot 的平均分要隨技巧層級上升 | 分數來自「事件次數」的品類（假設：`melee-duel`、`shmup`、節奏類） | 知識庫 16／測試庫 | 假設，門檻未定 |
| 標成可格擋的多段招，卸勁第一段後其餘段不得命中 | `melee-duel` | 測試庫（no forced hit 的延伸） | 假設 |
| 有 `display` 的 class 會蓋掉 `hidden` 屬性；範本樣式沒有 `[hidden]` 規則 | 全部（DOM UI） | 範本 `index.html`、知識庫 `kind: lesson` | 範本是否有同樣寫法：unknown |
| 改了 sim 版本後，舊版的證據報告要先重跑再做體驗評測 | 全部 | 已有 `RULE-REPORT-FRESH`；本次是沒執行，不是沒規則 | 不需晉升 |

## 7. 輸出檢查

- [x] 第一段是樣本邊界。
- [x] 每張 P0／P1 卡指得到證據編號。
- [x] 截圖各寫了看得到的事實與含義（E013、E014、E018）。
- [x] 看到與第一次用到分開記（E008 是實際出招次數）。
- [x] `low` 標了原因（E009）；真人相關的都標 unsupported。
- [x] 每張卡有最小改動、旋鈕、驗證、通過與停止條件、落點。
- [x] 沒有排除清單裡的建議；沒有另寫門檻數字。

事後一行：查之前打算直接重跑 N5；看到分數對技巧不敏感、終頭目卸勁必中；改成先回 N2 改兩條規格再重驗。決定有改變。
