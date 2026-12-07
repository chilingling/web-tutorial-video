# 安全策略

## 报告漏洞

请不要在公开 issue 里报告安全问题。通过 GitHub 的 [私下报告漏洞](https://github.com/chilingling/web-tutorial-video/security/advisories/new) 提交，写明复现步骤和影响范围。

## 范围

以下问题属于安全问题：

- 凭证（`~/.tutorial-video/credentials.json`、模型配置的 `apiKey`、URL 里的鉴权参数）出现在命令输出、`run.log`、`run-report.json`、截图以外的产物或成片字幕里。
- 分镜或网页内容能让 `tv.mjs` 执行分镜以外的操作，或者读写运行目录和用户配置目录以外的文件。
- harness 的运行目录（默认 `~/.cache/web-tutorial-video/harness-runs/`）、汇总（`harness/reports/`）或改进库（`harness/library/`）里出现模型渠道的密钥。

成片画面里本来就会出现被录制网站的内容（包括真实账号名），这不属于漏洞；交付前请按 `qa.md` 的「人工审核」一行检查。

## 支持的版本

只维护 `main` 分支的最新版本。
