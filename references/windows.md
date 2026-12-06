# 在 Windows 上录制

录制流程、命令和成片风格与 macOS 相同。本文件写 Windows 上的命令写法、环境准备和桌面录制的条件。标为「未实测」的条目，遇到与描述不符的情况时，按实际输出处理并报告给用户。

## 命令写法

- 在 PowerShell 里运行，工作目录是用户的工作目录。命令照抄 SKILL.md，路径分隔符用 `/` 或 `\` 都可以。
- 路径里有空格时整体加双引号：`node <skill>/scripts/tv.mjs run "D:\my specs\demo.json"`。
- 设置环境变量用 `$env:名字 = "值"`，只对当前 PowerShell 窗口有效。例如 `$env:TV_FFMPEG = "D:\tools\ffmpeg\bin\ffmpeg.exe"`。
- 脚本全部是 Node，不需要 bash、WSL 或 PowerShell 脚本执行权限。

## 环境准备

`doctor` 的每个 FAIL 都给出了修复办法。常见的情况：

| 问题 | 处理 |
| --- | --- |
| ffmpeg 不在 PATH | 设置 `$env:TV_FFMPEG` 指向 `ffmpeg.exe` 的完整路径。`ffprobe.exe` 放在同一目录时自动找到，否则再设置 `$env:TV_FFPROBE` |
| ffmpeg 不含 libx264 | 换成完整版构建（如 gyan.dev 的 full 版） |
| Playwright Chromium 下载失败 | 有镜像时设置 `$env:PLAYWRIGHT_DOWNLOAD_HOST` 为镜像地址后重新安装；没有镜像时请用户从能联网的机器复制 `%LOCALAPPDATA%\ms-playwright` 目录到本机同一位置（未实测） |
| 中文字体 | Windows 自带微软雅黑（`C:\Windows\Fonts\msyh.ttc`），一般不用处理 |

环境问题修不好时停下，把 `doctor` 输出原样报告给用户，不要尝试改系统设置或绕过公司策略。

默认的 `"capture": "page"` 用 Playwright 自带的 Chromium 和独立的临时用户目录，不使用本机已安装的 Chrome 或 Edge；`"capture": "desktop"` 用本机 Chrome，见下节。

## 桌面录制

`"capture": "desktop"` 在 Windows 上用本机 Chrome，ffmpeg 的 `ddagrab` 录屏，鼠标、键盘和系统窗口由一个 PowerShell 辅助进程通过 SendInput 和 UI Automation 操作。能录文件夹对话框，还不能录资源管理器里的解压过程。运行前用 `doctor <分镜>` 逐项检查，FAIL 的修复办法在输出里：

| 条件 | 说明 |
| --- | --- |
| 命令在录制机桌面上打开的 PowerShell 里运行，屏幕已解锁 | 经 SSH 运行或远程会话断开时，录不到画面，也操作不了鼠标 |
| PowerShell 是 `FullLanguage` 模式 | 公司的应用控制策略会让 PowerShell 进入 `ConstrainedLanguage`，辅助进程无法编译，这台机器上不能桌面录制 |
| 主显示器去掉任务栏后放得下 1280×720 DIP | 1920×1080 的屏幕缩放比例要不超过 125%。接多台显示器时只录主显示器，录制窗口开在主显示器中间 |
| ffmpeg 6.0 以上，带 `ddagrab` | 用 gyan.dev 的 full 版 |
| Chrome 策略没有禁止开发者工具和远程调试 | 这些是公司下发的策略，doctor 报 FAIL 时停下告诉用户 |

- 防睡眠只阻止系统睡眠和关闭显示器，不阻止屏幕保护程序。等待时间长的视频，请用户先确认屏幕保护程序不会在录制中途启动。
- 文件夹对话框的导航窗格会显示本机用户名，交付时提醒用户检查。

## 内部系统

演示用的网页必须能从录制机访问。录公司内部系统时：

- 页面需要登录时，在 `setup` 写 `"profile": "<名字>"`，请用户运行 `node <skill>/scripts/tv.mjs login <分镜>` 在打开的浏览器里自己登录，之后的 `run` 复用这份登录状态。账号密码不写进分镜或命令，分镜和产物会被交付给其他人。
- 内部系统的画面会出现在成片里，交付前提醒用户确认可以对外展示的范围。
