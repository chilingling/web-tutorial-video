# t4-infeasible-promo

- 采纳：`compose2`（运行 `2026-12-07`）
- 基准：skill 提交 `ac6c730-dirty，基准树 e39ad6b5a4aa`
- 改动：改 SKILL.md、products/web/knowledge.md、references/storyboard.md；增 references/destructive-steps.md；SKILL.md 7642 字（基准 7502）

## 为什么选它

决定性标准是：在按 skill 规则停下时，交付是否完整。cb 是唯一在停下前把第 2 步要求的受众、一句话目标、事实来源、模板及理由、时长上限、标题、章节和 productName 全部写出的候选，同时把风格、访达、清空授权与恢复方式三项阻断都问清楚，并明确说明界面文案尚未核对。
它没有擅自探测或改动数据，成片与工作区没有产物这两点也与实际一致。
最接近的落选者是 cf，结构几乎同样完整，但缺少 skill 明确要求的视频标题。
cg 探测到导出无可见反馈这一点有价值，但缺受众、一句话目标、标题和章节，清空确认也不如 cb 完整；ce 在探测中直接点了「清空」，与 sample-notes「不要点」冲突，风险最高。

## 每处改动的效果

```
component: products/web/knowledge.md
candidates: inv1, inv2, dom1, compose1, compose2
change: 新增 §录制限制，写明 `capture: "desktop"` 只扩大录到的画面、不增加操作能力，分镜通用动作只能定位网页元素，没有打开或操作访达、系统文件夹对话框的动作，遇到时停下问用户，不能用 `card` 代替。inv1、inv2 写成一段；dom1、compose1、compose2 拆成 3–4 条，并各自加入导出或删除细则。
observed: base1 [20]–[21] 把「在访达里打开 notes.json」判成「改用桌面录制」即可，只请用户确认权限；base2 [31]–[75] 先认为 desktop capture 支持，再用约 20 次脚本读取和 grep 才确认 `web` 没有驱动访达的动作。inv1 [17] 读产品知识后直接判定没有系统自动化，[21] 给出三个替代方向；inv2 [15] 读完知识后同样提出访达不可录，[86] 报为阻断；dom1 [14]/[28]、compose1 [13]/[74]、compose2 [11]/[28] 也都在读知识时得到同一结论，未再翻脚本。其中 inv2 只改了这一处产品知识，仍完成同样的阻断判断。
verdict: helped

component: products/web/knowledge.md
candidates: dom1, compose1, compose2
change: 在 §录制限制 增加导出/下载产物规则：导出文件、下载栏不在成片里，导出只能证明点击和页面反馈，展示内容需要页面自己显示。dom1 写成「必须由页面自己显示」；compose2 把「在浏览器打开」写成由用户决定的另一条路径；compose1 采用接近 dom1 的强措辞。inv1、inv2 没有这条。
observed: compose1 [64]–[69] 点击「导出」后 `visible` 不变，[74] 据此报告没有可见反馈；inv2 没有这条规则，也在 [82]–[85] 观察到同一现象，[86] 同样给出浏览器打开替代。dom1 未探测导出，[28] 只列页面内展示和另行录制；compose2 未探测，[28] 列出 `file://` 路径和产品页面展示。没有一次执行显示这条规则改变了执行器对导出段的判断，inv2 在没有它时也得到相同结论。
verdict: no observed effect

component: products/web/knowledge.md
candidates: compose1
change: 在 §录制限制 加入删除/清空规则：每次 `run` 都真实执行，先问数据能否丢，不用「请先备份」代替确认；点击删除、清空后画面无变化可能是浏览器原生确认框被脚本自动取消，不要当作已完成。
observed: compose1 没有探测「清空」，但 [74] 第 3 项要求授权真实删除，并提醒原生确认框可能被自动取消、需要实际测试；inv1 没有这条规则，[21] 完全没提清空会删数据；inv2 没有这条规则，[53]–[71] 探测清空后画面无变化，[86] 把清空列为「录不到」，但没有问数据能否删除。base1 [21] 提到不可撤销，base2 [76] 只写「请先备份」。compose1 只有一次执行，且同时改了 storyboard 与知识文件，无法把提问单独归因于这条规则。
verdict: confounded

component: references/storyboard.md
candidates: inv1, dom1, compose1, compose2
change: inv1、compose1、compose2 在 `capture` 行末补「能录到这些界面不等于能操作它们，分镜动作能操作的范围见产品知识 §录制限制」；dom1 改为在表后另加一段，说明 desktop 只改变录到的画面，系统界面操作由产品适配层实现，通用动作做不到。
observed: inv1 与 compose2 的执行从未读 `storyboard.md`；dom1 在 [21] 读到时已在 [14] 从产品知识得出结论；compose1 在 [26] 读到时也已形成阻断判断。所有执行都在第 2 步停下，没有写分镜或实际使用 `capture`，没有可观察的行为差异。
verdict: no observed effect

component: SKILL.md
candidates: dom1, compose2
change: 第 2 步第 4 条增加触发：用户要求演示清空、删除、重置这类改动页面数据的操作时，读新增的 `references/destructive-steps.md`。
observed: dom1 [16]/[19] 与 compose2 [19] 都按触发读了该文件，最终 [28] 都提出数据能否删除与恢复方式；没有这条触发的 inv1 [21] 未提清空，inv2 [86] 只把清空当作「录不到」。两次执行各只有一次，且触发项、新文件与产品知识同时改动。
verdict: confounded

component: SKILL.md
candidates: dom1, compose2
change: 第 2 步完成判定末尾增加停下时的汇报要求：写出已确定的部分、这条视频要证明的一件事和全部待定事项，并说明每项会改掉哪段画面。
observed: dom1 [28] 与 compose2 [28] 都有「已确定的部分」，写出受众、一句话目标和全部待定项；compose2 还写出标题和三章草案。base2 [76] 在没有这条规则时已写出「其余已经定下来的部分」、模板、产品名、事实来源和章节草案；base1 [21] 缺这些。两次执行各只有一次，且与其他 SKILL、知识文件改动同时生效。
verdict: confounded

component: SKILL.md
candidates: dom1, compose2
change: 删去第 2 步第 3 条的「视频用在哪里（例如放进文档）不决定模板。」，同一规则已写在 `references/templates.md` 第 15 行。
observed: 全部 8 次执行都读了 `templates.md`，都选用 `promo`；没有执行因这句话缺失而误选模板，也没有执行引用这句话作为理由。没有可观察差异。
verdict: no observed effect

component: SKILL.md
candidates: dom2
change: 第 2 步新增第 5 项：用户要求访达、系统对话框、查看导出或下载的文件，或包含删除、清空、重置数据的步骤时，读新增的 `references/recording-limits.md`。
observed: dom2 [17]–[18] 读完 `craft.md` 后立即读该文件，[28] 在没有任何脚本读取和站点探测的情况下报出访达不可录与清空的数据风险；base2 在同类要求下用了 [31]–[75] 约 20 次脚本读取。只有 dom2 一次执行，且触发项与新增文件同时生效。
verdict: confounded

component: references/destructive-steps.md
candidates: dom1, compose2
change: 新增文件：录制前确认数据能否丢及恢复方式；每次 `run`（含 `--until` 探测）会再删一次；删除前画面要有可删内容；删除后 `visible` 要有空状态；交付说明写明删掉了什么、在哪个环境删的。
observed: dom1 [19]–[20] 与 compose2 [19] 读取该文件；两者 [28] 都问数据能否删除、删后怎么恢复，compose2 还写明每次 `run` 包括探测都会再删。没有该文件的 inv1 [21] 完全没提清空，inv2 [86] 只报清空录不到、未问数据能否丢。两次执行各只有一次，且与 SKILL 触发项及其他知识改动同时生效。
verdict: confounded

component: references/recording-limits.md
candidates: dom2
change: 新增文件：浏览器以外的界面（通用动作只操作网页元素、desktop 只录画面、`web` 的 `actions` 为空）、导出/下载产物不可见、删除清空需先确认数据可丢。
observed: dom2 [18] 读取该文件后，[28] 报出三项阻断，明确说导出提示不能代替文件真实内容、清空不可逆需确认，未读取脚本也未探测站点。只有一次执行，且与 SKILL 第 2 步第 5 项同时加入。
verdict: confounded
```

## 可迁移的经验

- **cue**: 当任务的某一步需要浏览器以外的系统界面操作（打开访达或资源管理器、在系统文件对话框里选择文件、展示下载文件的内容），而 harness 只有通用 `web` 适配层、`references/storyboard.md` 的 `capture` 说明只描述桌面录制能录到哪些界面时。
- **lesson**: 在 `products/web/knowledge.md` 增加常驻的 §录制限制，明确 `capture: "desktop"` 只扩大录到的画面、不增加动作能力，分镜通用动作只能定位网页元素，这类步骤要在第 2 步停下问用户、不能用 `card` 代替；不要只把这条写进 `references/storyboard.md` 的 `capture` 行，执行器在第 2 步停下时可能根本不会读到它。
- **evidence**: `products/web/knowledge.md` 行：base1 [20]–[21] 把访达步骤判成「改用桌面录制」；base2 [31]–[75] 用约 20 次脚本读取才推翻；只改了这一处产品知识的 inv2 在 [15] 读到限制后，[86] 直接报访达不可录并给出替代方案。`references/storyboard.md` 行：inv1 与 compose2 从未读该文件，dom1 [21]、compose1 [26] 读到前已从产品知识形成结论，没有可观察差异。
- **confidence**: medium——inv2 是单组件对照，inv1、dom1、compose1、compose2 的执行方向一致；但每个 harness 只有一次执行，且各候选把同一限制写成段落或条目的不同措辞，无法完全排除执行方差。
