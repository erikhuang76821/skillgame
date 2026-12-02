# 折光 操作體驗驗證（依 GameDesignOS 的體驗分析架構）

- 日期：2026-12-02；對象：sim v4、2026-12-02 介面修改前後
- 架構來源：<https://github.com/DY-2026/GameDesignOS>（MIT）。用到 `game-experience-analyzer` 的樣本邊界門、Evidence Index、問題卡、驗證計畫、快速診斷報告模板，以及 `game-experience-density-optimizer/references/interaction-prediction-lens.zh-CN.md` 的「預測 → 行動 → 回饋 → 修正」檢查。該架構的內容當作方法使用，沒有把它的檔案複製進本 repo。
- **操作者是 AI（Claude），用滑鼠事件模擬，不是真人、不是手指。** 這份文件不能當作 N9 的真人試玩資料。

## 1. 樣本邊界門

| 欄位 | 內容 |
|---|---|
| 樣本邊界（`sample_boundary`） | 三段操作，全部在 dev 版、桌機瀏覽器內嵌窗格。A：修改前，375 × 812，種子 4242，手動拖曳與點擊約 8 發，其餘用腳本推進到結算，共兩局。B：修改後，375 × 812，種子 4242，逐項驗證九項修改，另有兩局腳本逐幀（共 2,150 幀）。C：修改後，第 1 題，看畫面用「點盤面瞄準、點太陽發射」玩了 3 發（打碎 4 塊、20 分），之後窗格尺寸變動，中止。素材是靜態截圖與頁面狀態讀值，沒有錄影。 |
| 可判斷範圍（`supported_judgment_scope`） | 靜態版面與資訊層級；觸控目標尺寸；輸入規則（哪個動作會發射）；預覽線與實際結果是否一致；預警狀態是否出現、HUD 讀值是否正確；結算畫面的資訊。 |
| 不可判斷範圍（`unsupported_judgment_scope`） | 手指操作的手感與遮擋（只有滑鼠）；動畫節奏、打擊感、音效（窗格在背景，約每秒 1 幀）；手機實機的延遲與幀率；真人第一次看到畫面時懂不懂；第 3 段以後密集盤面的實際瞄準難度（只看過美術預覽頁）。 |
| 關鍵 unknown（`key_unknowns`） | 觸控瞄準偏移 110 是否順手；新手看不看得懂鏡面；預警脈動夠不夠醒目又不煩；「點盤面只瞄準」會不會讓人以為遊戲沒反應。 |

置信度上限：靜態 UI 與輸入規則可到 high；動態與手感的判斷最高 low（依該架構的能力矩陣，截圖不能支撐手感判斷）。

## 2. 診斷路由

| 欄位 | 內容 |
|---|---|
| 診斷包 | `core_loop_diagnosis` |
| 對應 modes | `ux_ui`、`problem_diagnosis` |
| 輔助鏡頭 | 交互預測鏡頭（預測、行動、回饋、修正） |
| 本次不啟用 | Hook／Loop／Link／Surprise 四步法、商業化、PV、前瞻機會、MDA（與操作驗證無關，或樣本不足） |

## 3. Evidence Index

定位欄：A／B／C 是上面的操作段；畫面座標以 720 × 1280 的世界座標描述區域。

| evidence_id | 定位 | event_type | observed_fact | supports_judgment | confidence |
|---|---|---|---|---|---|
| E001 | A，瞄準中，盤面中央 | `confusion_signal` | 在盤面單點一下，光立刻朝該點射出；「本段剩」6 → 5，該發沒有打碎任何晶塊 | 單點即發射會造成誤射 | 0.95 |
| E002 | A，演出中與演出後 | `confusion_signal` | 演出中點擊是跳過，演出結束後同一個點擊變成發射 | 同一動作兩種意義，時機差一點就丟一發 | 0.9 |
| E003 | A，底線，離底線剩 1 列 | `failure_signal` | 底線由紫轉橘，線寬 6；晶塊與 HUD 沒有變化 | 壓線預警只有一條細線 | 0.9 |
| E004 | A，結算畫面 | `failure_signal` | 「本段剩 2 發」時因壓線結束；HUD 沒有顯示離底線幾列 | 兩個限制只顯示一個 | 0.9 |
| E005 | A，第 1、2 段晶塊邊緣 | `confusion_signal` | 鏡面是寬 16 的白條，貼在格線上；相鄰兩塊的白條落在同一條縫 | 鏡面不醒目、看不出屬於哪一塊 | 0.75 |
| E006 | A，右上角 | `feature_exposure` | 音效／特效按鈕實測 46 × 18 px，字 9.4 px；HUD 標籤 11.5 px | 觸控目標與字級偏小 | 0.95 |
| E007 | A，開始畫面 | `feature_exposure` | 五條規則一次列完，其中一條是計分公式 | 第一次進遊戲要讀的字太多 | 0.7 |
| E008 | A，結算畫面 | `feature_exposure` | 只有分數與最佳；「落空 9 發」與得分在同一欄 | 分數沒有參照，欄位意義混在一起 | 0.8 |
| E009 | A，畫面上下 | `feature_exposure` | 375 × 812 時上下各約 70 px 沒有內容 | 長螢幕留白 | 0.9 |
| E010 | A，拖曳瞄準 | `control_release` | 瞄準線指向指標所在位置 | 用手指時目標會被手指蓋住（推論，沒有手指實測） | 0.5 |
| E011 | B，瞄準中，盤面 | `control_release` | 單點後 `shots` 仍為 0，提示顯示「點太陽發射，或拖曳後放手」；拖曳放手後 `shots` 為 1 | 誤射已排除，發射要明確動作 | 0.95 |
| E012 | B，HUD 右上 | `feature_exposure` | 「離底線 N 列」隨每發更新：2 列無色、1 列橘底、貼線紅底「已貼底線」 | 兩個限制都看得到 | 0.95 |
| E013 | B，底線與最低兩列 | `failure_signal` | 預警時底線寬 14，最低兩列晶塊縮放脈動（截圖看得到大小差） | 預警有三個管道 | 0.7 |
| E014 | B，右上晶塊 | `feature_exposure` | 鏡面板 80 × 22，畫在自己那一格內，離格線 1；開始畫面有同樣造型的圖例 | 鏡面較醒目、歸屬明確 | 0.75 |
| E015 | B，下方兩角 | `feature_exposure` | 音效／特效按鈕實測 40 × 44 px | 觸控目標接近 44 px | 0.95 |
| E016 | B，結算畫面 | `feature_exposure` | 進度條、「滿分 2800」、三欄明細（項目、數量、得分） | 分數有參照 | 0.9 |
| E017 | B，375 × 812 | `feature_exposure` | 背景延伸到畫面上下邊；逐幀 2,150 幀 Draw Call 都是 1 | 留白已補，沒有增加批次 | 0.95 |
| E018 | C，第 1 段第 1 發 | `decision_point` | 點第 4 欄，預覽線穿過同欄兩塊再由上牆折回；發射後分數 0 → 10 | 預覽線與結果一致，能據此規劃一發兩塊 | 0.9 |
| E019 | C，第 1 段第 2 發 | `decision_point` | 預覽第一段擦過兩塊的邊角，折回的淡線穿過另一塊；發射後分數 10 → 20 | 反彈後的路線也讀得到並成真 | 0.85 |
| E020 | C，第 2 發之後 | `confusion_signal` | 跳過演出後等 1 秒再點盤面，第一次點擊沒有改變瞄準線，第二次才有 | 可能是演出尚未結束時的點擊被當成跳過；也可能是背景分頁的時序造成 | 0.45 |

E010、E020 低於 0.6：前者沒有手指實測，後者無法分辨是設計問題還是量測環境（背景分頁每秒約 1 幀）造成。

## 4. 交互預測鏡頭（修改後）

| 階段 | 問題 | 觀察 | 證據 |
|---|---|---|---|
| 預測 | 玩家知道這一發會怎樣嗎？ | 預覽線畫到第 1 次反彈後的下一個碰撞點，兩發的結果都與預覽相符。第 2、3 次反彈不畫，要自己推 | E018、E019 |
| 行動 | 輸入穩定、符合意圖嗎？ | 單點只瞄準、拖曳放手或點太陽才發射；◀ ▶ 可微調。觸控偏移沒有手指實測 | E011、E010 |
| 回饋 | 世界有清楚回應嗎？ | 分數、剩餘發數、離底線列數都即時更新。動畫與音效的強度這次看不到 | E012、E016 |
| 修正 | 能據此調整下一發嗎？ | 預覽線發射後留著；落空時計數框會抖（程式有，這次沒看到動態） | E018 |

斷點判斷：修改前的斷點在「映射不清」（同一個點擊有兩種意義，E001、E002）。修改後這個斷點已排除；剩下不確定的是觸控偏移是否增加映射成本（unknown）。

## 5. 問題卡

I001–I009 是修改前找到、已在 2026-12-02 修改的；I010–I012 是仍然開著的。

```yaml
- issue_id: I001
  priority: P0
  diagnosis_pack: core_loop_diagnosis
  symptom: 在盤面單點就發射；跳過演出的點擊晚一點就變成發射
  evidence_refs: [E001, E002]
  root_cause_hypothesis: 證據支持：pointerup 只檢查位置，不檢查有沒有拖曳
  impact: 白丟一發，直接扣分（省發數是計分項），而且不是玩家的判斷失誤
  fix_action: 位移小於 FEEL.aim.tapSlop 的點擊只移動瞄準線，並提示發射方式
  owner: game/src/main.js
  status: 已修改，E011 驗證
  validation: { metric: 單點後的發數, method: 自動操作, pass_threshold: 發數不變, stop_condition: — }

- issue_id: I002
  priority: P0
  symptom: 壓線預警只有一條細線；HUD 只顯示發數，看不出離壓線多近
  evidence_refs: [E003, E004]
  root_cause_hypothesis: 證據支持：預警只改了底線的顏色
  impact: 結束來得突然，玩家學不到是哪一發該先清最低列
  fix_action: HUD 加「離底線 N 列」，剩 1 列與貼線變色；底線加粗；最低兩列晶塊脈動
  owner: game/src/ui/hud.js、main.js
  status: 已修改，E012、E013 驗證（脈動只看到靜態畫面）

- issue_id: I003
  priority: P1
  symptom: 鏡面是細白條，相鄰兩塊共用一條縫
  evidence_refs: [E005]
  root_cause_hypothesis: 假設：對比與歸屬不足會讓人誤判哪一面能打
  impact: 讀盤面是這個遊戲唯一的技巧來源，讀錯等於落空
  fix_action: 鏡面板 80 × 22、加深、內縮到自己那一格；開始畫面放圖例
  owner: game/src/render/view.js、assets/palette.js
  status: 已修改，E014 驗證（只有靜態、沒有真人確認）

- issue_id: I004
  priority: P1
  symptom: 手指會蓋住瞄準的目標
  evidence_refs: [E010]
  root_cause_hypothesis: 假設（沒有手指實測）
  impact: 第一下總是盲瞄，要靠 ◀ ▶ 補
  fix_action: 觸控時瞄準點在手指上方 FEEL.aim.touchLift
  owner: game/src/main.js
  status: 已修改，未驗證
  unsupported_by_sample: true

- issue_id: I005
  priority: P2
  symptom: 音效／特效按鈕 46 × 18 px，字級偏小
  evidence_refs: [E006]
  status: 已修改，E015 驗證

- issue_id: I006
  priority: P2
  symptom: 開始畫面五條規則含計分公式
  evidence_refs: [E007]
  status: 已修改（三條規則，計分可展開），沒有真人確認

- issue_id: I007
  priority: P2
  symptom: 結算沒有參照；落空發數與得分同欄
  evidence_refs: [E008]
  status: 已修改，E016 驗證

- issue_id: I008
  priority: P3
  symptom: 長螢幕上下留白
  evidence_refs: [E009]
  status: 已修改，E017 驗證

- issue_id: I009
  priority: P2
  symptom: 兩個限制（每段發數、壓線）只顯示一個
  evidence_refs: [E004]
  status: 與 I002 一起修改，E012 驗證

- issue_id: I010
  priority: P1
  symptom: 跳過演出後緊接著的點擊可能沒有作用
  evidence_refs: [E020]
  root_cause_hypothesis: 假設：演出尚未結束時的點擊被當成第二次跳過；也可能只是背景分頁的時序
  impact: 玩家以為點了沒反應
  fix_action: 先不改；在前景分頁或實機重現後再決定
  status: 開著
  unsupported_by_sample: true

- issue_id: I011
  priority: P2
  symptom: 預覽線只畫到第 1 次反彈後，第 2、3 次反彈要自己推
  evidence_refs: [E018, E019]
  root_cause_hypothesis: 這是規格的設計（PREVIEW_BOUNCES = 1），不是缺陷；記在這裡是因為它決定了「預測」這一段的難度
  impact: 技巧空間的來源；對新手可能偏難
  fix_action: 不改；由真人試玩判斷
  status: 開著（設計決定）

- issue_id: I012
  priority: P2
  symptom: 規格 gdd/05 的操作說明還沒寫「單點不發射」與觸控偏移
  evidence_refs: [E011]
  impact: 規格與程式不一致
  fix_action: 補一句；會讓 N2、N5 的核准過期，需要使用者決定時機
  status: 開著
```

## 6. 驗證計畫

只列會改變判斷的項目。這些都要真人與手指，也就是 N9 要收的資料。

```yaml
- validation_id: V001
  target_judgment: 觸控瞄準偏移讓目標看得見，而且不會讓人瞄不準
  evidence_refs: [E010]
  unknown_to_resolve: 偏移 110 是幫助還是干擾
  minimum_sample: 1 人、手機實機、同一題各玩一局（偏移 110 與偏移 0）
  method: playtest
  metric: { primary: 落空發數, secondary: [使用 ◀ ▶ 的次數, 口頭回饋] }
  pass_threshold: 偏移版的落空發數不多於無偏移版，且玩家沒有說瞄不準
  kill_condition: 玩家說線不跟手
  decision_after_result: { pass: 保留, fail: 把 FEEL.aim.touchLift 設為 0 }

- validation_id: V002
  target_judgment: 新手看得懂鏡面
  evidence_refs: [E005, E014]
  unknown_to_resolve: 圖例加上加粗的鏡面板夠不夠
  minimum_sample: 1 位沒玩過的人，玩到第 2 段
  method: playtest
  metric: { primary: 前 10 發裡打到鏡面而落空的次數, secondary: [有沒有主動問那條銀色的是什麼] }
  pass_threshold: 落空後下一發會改從別的面打
  kill_condition: 連續 3 發打同一面鏡子
  decision_after_result: { pass: 維持, fail: 第 1 段加一發示範，或鏡面再加強 }

- validation_id: V003
  target_judgment: 壓線預警來得及讓人反應
  evidence_refs: [E012, E013]
  unknown_to_resolve: 脈動與變色在動態下醒不醒目、煩不煩
  minimum_sample: 1 人，至少一局進入預警
  method: playtest
  metric: { primary: 進入預警後有沒有先打最低列, secondary: [口頭回饋] }
  pass_threshold: 進入預警後的下一發瞄的是最低列
  kill_condition: 玩家說沒注意到，或說一直閃很煩
  decision_after_result: { pass: 維持, fail: 調 FEEL.danger 的幅度與頻率 }

- validation_id: V004
  target_judgment: 「點盤面只瞄準」不會被當成沒反應
  evidence_refs: [E011, E020]
  unknown_to_resolve: 提示字夠不夠；跳過後的點擊會不會被吃掉
  minimum_sample: 1 人，前景分頁或實機，10 發
  method: playtest
  metric: { primary: 點盤面後多久完成發射, secondary: [有沒有重複點同一處] }
  pass_threshold: 第 3 發起不再重複點
  kill_condition: 玩家找不到怎麼發射
  decision_after_result: { pass: 維持, fail: 加長按發射或在太陽上加提示動畫；I010 另外查 }
```

## 7. 這份文件沒有做的

- 沒有產出該架構要求的結構化 JSON（`structured-output.schema.json`）；只照模板寫了 Markdown。
- 沒有附截圖檔：截圖只存在這次工作階段的工具結果裡，沒有存進 repo。
- 沒有跑該架構的 `python -m gamedesignos` 路由與 workspace；直接讀 `SKILL.md` 與模板套用。
