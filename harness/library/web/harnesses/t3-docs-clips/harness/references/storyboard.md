# 分镜格式（tutorial.json）

分镜是一个 JSON 对象。JSON 不允许注释和末尾多余的逗号，引号用英文半角 `"`。

本文件是所有产品共用的格式。产品自己的页面、`setup` 字段、动作和已验证的目标写在当前产品的 `products/<产品>/knowledge.md`，两份一起看。

## 顶层字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 小写字母、数字、连字符，用作运行目录名，如 `first-task` |
| `product` | 否 | 录的是哪个产品：`products/` 下的目录名，默认 `"web"`（任意网站，不加载扩展）。决定可用的页面、动作和 `setup` 字段，以及读哪份 `products/<产品>/knowledge.md` |
| `template` | 否 | `"tutorial"`（默认）、`"promo"`、`"doc-clip"`，决定片头、章节过渡和片尾，见 `templates.md` |
| `title` | 是 | 视频标题，显示在片头（`doc-clip` 没有片头，标题只用于文件和文字版） |
| `subtitle` | 否 | 片头的副标题，写前提或适用对象，如「已安装扩展 · 快速入门」。不写时长 |
| `productName` | 否 | 片头、片尾、结束卡上的产品名，不超过 20 字。产品没有默认署名时必须写（`"product": "web"` 就是这种情况，写网站或产品名）；有默认署名时只在用户明确指定产品名时写，不写时用默认署名里的产品名（产品知识 §署名）。字幕引用界面上的名称时仍用界面原文 |
| `style` | 否 | 视觉风格：`"studio"`（默认）、`"anime"`、`"notebook"`、`"pixel"`。只在用户要求某种风格时写，见 `templates.md` §视觉风格 |
| `cover` | 否 | 封面：`{"title": "不超过 16 字的短标题", "step": "步骤 id"}`，两项都可以不写。`title` 不写时用 `title`；`step` 是封面截图取哪一步，不写时取最后一步。`doc-clip` 不写，见 `templates.md` §封面 |
| `brand` | 否 | 品牌变体的名字，决定片头片尾的署名：产品名、宣传语、出品方 logo、片尾的联系方式和二维码。只在用户要求换署名时写，见 `templates.md` §署名与品牌变体 |
| `setup` | 否 | 录制前的准备，见下表和产品 `knowledge.md` §`setup` 字段 |
| `end` | 否 | 片尾：`{"title": "安装完成", "lines": ["下一步：……"]}`，`lines` 最多 2 行，每行不超过 28 字。`doc-clip` 不显示 |
| `maxSeconds` | 否 | 成片时长上限，默认取模板的上限（`tutorial` 180、`promo` 60、`doc-clip` 180），超过时 qa 给 WARN |
| `chapters` | 是 | 章节数组，每章 `{"title": "不超过 16 字", "steps": [...]}` |

`setup` 的通用字段：

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| `profile` | 名字，如 `"site"` | 复用 `login` 命令保存的已登录浏览器配置（用户在打开的浏览器里手动登录，保存在 `~/.tutorial-video/profiles/`）。演示网站需要登录时使用 |
| `window` | `{"width": 1640, "height": 900}` | 浏览器窗口大小，一般不改。默认值随模板：`doc-clip` 是 `{"width": 1600, "height": 987}`，网页区域正好 16:9，铺满画面；其余模板是 1640×900。`"capture": "desktop"` 时不生效 |
| `capture` | `"page"`（默认）/ `"desktop"` | `page` 只录浏览器里的网页画面。`desktop` 用本机 Chrome，录主显示器中间 1280×720 的区域（macOS 上是屏幕点，Windows 上是按缩放比例换算前的 DIP），画面里有浏览器工具栏和系统文件夹对话框（macOS 上还有 Finder 窗口），用于要录到浏览器以外的系统界面的教程，以及用户要求画面里有真实浏览器窗口的视频（任何模板都可以用，成片是浏览器窗口铺满画面，没有背景）；`open`（以及产品里打开网址的动作）会点击地址栏逐字输入网址，新页面用新标签页打开。`desktop` 支持 macOS 和 Windows（Windows 的条件见 `windows.md` §桌面录制），不支持 `profile`；录制期间屏幕上的鼠标由脚本控制 |

## 页面

`target.page` 和部分动作的 `page` 取下表的值，或产品 `knowledge.md` §页面 列出的值。不写时指当前在前台的页面。

| 值 | 页面 |
| --- | --- |
| `host` | 普通网页标签页（第一个标签页） |

## 步骤

每一步是一个对象，`do` 指定动作。所有步骤都可以带：

- `say`：这一步开始时显示的字幕，一直显示到下一条字幕或本章结束。不超过 32 字。
- `id`：步骤名，供 `run --until` 使用；不写时自动生成 `c<章>s<步>`，如 `c2s1`。
- `focus`：这一步的强调，`"auto"`（默认）、`"zoom"`、`"spotlight"`、`"off"`，用法见 `templates.md` §强调。
- `mark`：在这一步的目标上画标注，`"arrow"`（箭头）、`"circle"`（强调圈）、`"underline"`（下划线），全片最多 4 处，用法见 `templates.md` §标注。

下表是通用动作，产品自己的动作见产品 `knowledge.md` §动作。

| `do` | 必填字段 | 可选字段 | 作用 |
| --- | --- | --- | --- |
| `open` | `url` | `page` | 在页面（默认 `host`）打开网址 |
| `click` | `target` |  | 光标移到目标并点击 |
| `hover` | `target` |  | 光标移到目标并停留 |
| `type` | `target`，以及 `text` 或 `secret` 二选一 | `enter`（输完按回车）、`clear`（先清空） | 点击输入框后逐字输入。账号、邮箱、密码用 `secret` 写凭证引用名，见 §凭证 |
| `press` | `key` | `page` | 按键，如 `Enter`、`Escape`、`Tab` |
| `wait` | `target`、`text`、`ms` 三选一 | `gone`、`timeout`、`page`、`speed` | 等目标出现（`gone: true` 时等它消失）或等固定毫秒。超过 3 秒的等待自动加速 |
| `scroll` |  | `target`、`by`、`page` | 把目标滚到画面垂直居中，或向下滚 `by` 像素（默认 400）。要展示某段内容时用 `target`，写那段内容自己的文字（如命令原文、`{"text": "README"}`），不用 `by` 估距离：`by` 滚完内容常停在画面底部，被字幕盖住，推近也会放弃。画面没有移动时 `run` 报 WARN |
| `pause` | `ms` |  | 停留，让观众看清结果 |
| `card` | `title` | `lines`、`ms` | 插入一张全屏说明卡（默认 2.4 秒）。录不到的操作不用卡片代替，见 `SKILL.md` 开头的录制范围说明 |

`speed`：1–16 的整数或 `"auto"`。`auto` 让这段等待在成片中约 3.5 秒播完，倍速最高 16；等待很长时成片里会超过 3.5 秒。

## 目标（target）

用下面字段之一定位元素，另外可加 `page`、`nth`（第几个匹配，从 0 开始）、`exact`（文字完全相等）。

| 写法 | 用途 |
| --- | --- |
| `{"text": "登录"}` | 界面上显示的文字，最常用 |
| `{"role": "button", "name": "发送"}` | 按按钮、链接等角色和名字定位 |
| `{"placeholder": "请输入"}` | 输入框的占位文字 |
| `{"label": "名称"}` | 表单项的标签 |
| `{"css": "#devMode"}` | CSS 选择器，只在产品 `knowledge.md` §已验证的目标 列出、或 `run` 输出的候选与控件列表里给出时使用 |

只定位可见元素。多个元素匹配时用第一个，需要别的用 `nth`。

不写 `exact` 时 `text`、`name` 按包含匹配：`{"text": "保存"}` 会先匹配到状态文字「未保存」。点按钮用 `role` 加 `name`；按钮名常带图标文字或快捷键（例如「保存 ⌘S」），这时不写 `exact`。

原生 `<select>`（浏览器自带的下拉框）不能靠按键改选项：展开后的选项菜单是浏览器或系统的弹层，录不进画面；`press` 方向键可能不改变当前值，`press` Enter 会提交所在的表单，`type` 会被当成输入框并报 WARN（下拉框不能这样改选项）。不要为下拉框单独安排 `hover` 或 `click` 步骤：目标常定位不到，会浪费一次 run。文档把选项写成「按需要」「可以」这类可选操作时，停在默认值，字幕只写默认值；文档要求改成某个选项时，停下问用户，不用按键或 `card` 代替。

## 凭证

账号和密码放在用户自己的凭证文件 `~/.tutorial-video/credentials.json`（环境变量 `TV_CREDENTIALS_FILE` 可以指定别的路径），由用户创建和填写。你不创建、不读取、不查找这个文件，`doctor <分镜>` 的「凭证」一行会说明分镜用到的凭证是否都配好了。文件格式：

```json
{
  "site": { "account": "…", "password": "…" },
  "signup": { "account": "tvdemo_{stamp}", "email": "tvdemo_{stamp}@example.com", "password": "…" }
}
```

- 分镜里写引用名 `<名字>.<字段>`，字段是 `account`、`email`、`password`，例如 `{"do": "type", "target": {"placeholder": "密码"}, "secret": "site.password"}`。账号密码的原值不能出现在分镜的任何字段里，`run` 会拒绝执行。
- 视频里能看到真实的账号，密码框只显示圆点。字幕只说动作（「输入账号和密码」），不写账号。脚本的输出和运行目录里，账号显示为 `<site.account>`，密码和 token 显示为 `***`。
- 演示注册时用带 `{stamp}` 的模板（上例的 `signup`）：每次 `run`（含 `--until`）生成一个新账号名，`run` 结束时把它写进 `~/.tutorial-video/created-accounts.txt`，由用户清理。注册页提交后回到登录页，接着用同一个引用名登录。
- 很多网站的登录接口按账号限流，重复登录可能让账号被锁定。用 `--until` 探测时停在点「登录」之前；演示的不是登录过程本身时，用 `setup.profile` 复用已登录配置。

## 运行产物

`run` 的运行目录（默认 `tmp/tutorial-video/<id>-<时间>/`）：

| 文件 | 内容 |
| --- | --- |
| `run.log` | 运行过程中每步完成时写一行，用来看进度 |
| `run-report.json` | 每一步的结果、耗时、截图；`createdAccounts` 是用凭证模板生成过账号的凭证名；`visible` 是这一步结束时画面上看得见的文字（按页面分）；`scrolled` 是 `scroll` 的实际位移（像素）；失败时有候选元素；`warnings` 是 run 的全部 WARN |
| `visible.md` | 按步骤列出 `visible`：每一步结束时画面上看得见的文字，用来核对字幕和画面 |
| `shots/` | 每一步结束时的截图，失败的带 `-FAILED` |
| `answer-<步骤id>.txt` | 产品动作记录的 AI 回答；产品没有这类动作时没有这个文件 |
| `timeline.json`、`video/` | 时间线与原始录像（`page` 模式每个页面一段，`desktop` 模式一段 `screen.mp4`），供 render 使用 |
| `final.mp4`、`final.srt`、`chapters.txt`、`transcript.md`、`contact.jpg`、`cover*.jpg` | render 的产物，`cover.jpg`、`cover-3x4.jpg`、`cover-wide.jpg` 是三种比例的封面 |
| `render.json` | 合成记录：`style` 是用的视觉风格，`marks` 是每处标注实际画成的样子（`asked` 和 `note` 说明为什么改了形状，`dropped` 说明为什么没画），`covers` 是封面文件 |
| `qa.md` | 质检结论 |
