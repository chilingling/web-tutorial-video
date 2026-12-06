# 接入新产品

录制核心（`scripts/`）只认识网页和通用动作。某个产品需要专用的页面、动作、启动配置或默认署名时，为它建一个产品目录。只是录一个普通网站时不用建，直接用 `"product": "web"`。

只在用户要求为某个产品建立录制能力时做这件事。录制一条视频的过程中（`SKILL.md` 的流程里）不新建产品目录，也不改已有产品的 `adapter.mjs`。

## 目录结构

```
products/<名字>/
├── adapter.mjs      必需：适配层，核心通过它的导出调用产品专用的部分
├── knowledge.md     必需：产品知识，执行模型写分镜时读它
├── brand.json       可选：默认署名
└── examples/        可选：示例分镜，每个文件一条完整的分镜
```

`<名字>` 用小写字母、数字和连字符，就是分镜里 `product` 的取值。`scripts/lib/product.mjs` 启动时扫描 `products/` 下含 `adapter.mjs` 的目录，新增产品不改核心代码。

## `adapter.mjs`

从 `products/web/adapter.mjs` 复制，它导出了全部接口项，每项的含义和签名写在注释里。只实现需要的项，其余保持 `web` 的空实现；导出名不能删，核心会直接调用。

常见的几种情况：

| 产品需要 | 实现哪几项 |
| --- | --- |
| 打开产品的特定页面（例如设置页）再操作 | `pages` 加页面名；`actions` 加一个打开它的动作，`run` 里用 `runner.context.newPage()` 打开并 `runner.attach(<页面名>, page)` 登记 |
| 浏览器扩展 | `prepare` 确定扩展目录，`launchArgs` 返回 `--disable-extensions-except=<目录>`、`--load-extension=<目录>`，`afterLaunch` 连接扩展；桌面录制还要实现 `extensionDirFor` |
| 与网页同屏的面板（例如浏览器侧边栏） | `dock` 写面板的页面名，合成时放在画面右侧 |
| 录制前写入配置或登录 | `setupKeys`、`setupDefaults`、`validateSetup` 声明并校验 `setup` 字段，`afterLaunch` 里执行 |
| 动作之间有先后要求 | `stepRules` 按步骤顺序检查，错误在 `check` 时报出 |
| 片头片尾有固定的产品名和 logo | `identityFile` 指向 `brand.json`，`appearance` 返回 logo 路径 |
| 环境里要先有某些东西（构建产物、配置文件） | `doctor` 里用 `add` 记检查项和修复办法 |

动作的 `run(runner, step)` 里可以用 `Runner`（`scripts/lib/runner.mjs`）的方法：`page(<页面名>)` 取页面，`click(target)`、`moveTo(...)` 操作光标，`log(<事件>, {...})` 记录合成用的事件。

核心对名为 `ask` 的动作有固定处理，产品有「提问并等待 AI 回答」这类动作时用这个名字：`focus`、`mark` 可以不带 `target`；动作把 `{ step: 步骤 id, prompt: 提问文字, answer: 回答文字, error: 是否报错（布尔）, expect: 期望出现的词 }` 追加到 `runner.answers`，并把回答写进运行目录的 `answer-<步骤 id>.txt` 后，`run` 和 `qa` 检查回答是否为空、是否报错、是否缺少 `expect` 里的词；`render` 把回答写进 `transcript.md`；封面默认取最后一个 `ask` 的画面。回答区的高亮框由动作自己用 `runner.log('highlight', ...)` 记录。

## `knowledge.md`

执行模型只按这份文件和 `references/` 写分镜，不读产品源码。按下面的小节写，没有内容的小节写「无」：

| 小节 | 写什么 |
| --- | --- |
| 事实来源 | 操作路径和字幕从哪里取：用户文档的路径、需求文档的位置，或「用户在对话里给的说明」。找不到时停下问用户 |
| 页面、`setup` 字段和动作 | 每个产品页面、`setup` 字段、产品动作的取值、必填字段和效果，以及动作之间的先后要求 |
| 已验证的目标 | 实际 `run` 通过过的 `target` 写法，尤其是 `css` 目标 |
| 署名 | 默认产品名和出品方，或「没有默认署名，分镜必须写 `productName`」 |
| 示例 | `examples/` 下各文件对应的模板和主题 |
| 录制限制 | 录不到的步骤和原因（例如需要关闭重开浏览器），遇到时停下告诉用户 |

## `brand.json`

字段与品牌变体相同（`templates.md` §署名与品牌变体），另有 `logo`：产品 logo 的 SVG 路径数组，取第一个存在的文件。路径相对 `brand.json` 所在目录，也可以写绝对路径。

## 验收

1. `node <skill>/scripts/tv.mjs doctor --product <名字>`：产品自己的检查项按预期输出。
2. 每个示例分镜运行 `check`，输出「分镜校验通过」。
3. 至少一个示例完整运行 `make`，`qa` 结论为「通过」，看一遍 `final.mp4` 和 `contact.jpg`。
4. 改了 `brand.json` 或 `appearance` 时，对同一个运行目录重新 `render`，确认片头片尾的产品名和 logo。
