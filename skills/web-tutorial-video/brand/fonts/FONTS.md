# 字体来源与许可

本目录的字体都按 SIL Open Font License 1.1 分发（许可证全文见 `OFL.txt`）。风格字体按 GB2312 的 6763 个汉字、ASCII 和常用中文标点裁剪成 woff2（裁剪范围；原字体没有的字不会出现），并改了字体内部名称：裁剪属于 OFL 所说的修改版本，修改版本不能使用原字体的保留名称。

| 文件 | 用于 | 原字体 | 版权 |
| --- | --- | --- | --- |
| `noto-sans-sc-chinese-simplified-400.woff2`、`noto-sans-sc-chinese-simplified-700.woff2` | 所有风格的正文（常规、粗体） | Noto Sans SC（Fontsource 子集） | (c) 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'（字体 name 表 nameID 0 的原文） |
| `anime-kuaile.woff2`（内部名 TV Anime） | `anime` 风格 | 站酷快乐体 ZCOOL KuaiLe，https://github.com/googlefonts/zcool-kuaile | Copyright 2018 The ZCOOL KuaiLe Project Authors |
| `notebook-wenkai.woff2`（内部名 TV Notebook） | `notebook` 风格 | 霞鹜文楷 Regular v1.530，https://github.com/lxgw/LxgwWenKai | Copyright 2021-2026 LXGW；Copyright 2020 The Klee Project Authors |
| `pixel-fusion-12px.woff2`（内部名 TV Pixel） | `pixel` 风格 | Fusion Pixel Font 12px 比例版简中 2026.11.10，https://github.com/TakWolf/fusion-pixel-font | Copyright (c) 2022, TakWolf (https://takwolf.com)；上游字形来源见下文 |

## Fusion Pixel 的上游字形来源

Fusion Pixel 由多套像素字体合成（见其 README §许可证）。与 12px 简体中文版相关的上游字体和它们许可文件里的版权声明：

| 上游字体 | 提供的字形 | 许可文件中的版权声明 |
| --- | --- | --- |
| 方舟像素字体 Ark Pixel Font，https://github.com/TakWolf/ark-pixel-font | 12 像素基础字形和度量 | Copyright (c) 2021, TakWolf (https://takwolf.com).（`LICENSE-OFL`） |
| 俐方體11號 Cubic 11，https://github.com/ACh-K/Cubic-11 | 12 像素繁体汉字补充 | 许可文件 `OFL.txt` 合并了多份上游声明，含 Copyright(c) 2005 M+ FONTS PROJECT、Copyright (C) 2002-2004 COZ |
| Galmuri，https://github.com/quiple/galmuri | 韩语相关字形 | Copyright © 2019–2025 Lee Minseo (quiple@quiple.dev)（`ofl.md`） |

裁剪只保留 GB2312 汉字、ASCII 和常用标点，韩文字形不在保留范围内；繁体补充字形是否有保留下来的，没有逐字核对。

## 实际缺字

按 GB2312 的 6763 个汉字逐字检查 cmap：

- `pixel-fusion-12px.woff2` 缺 36 字：鼗衮郄墼墚芪茚莜莸蓥蕹蘧褰彘嫠桊棼橼媵觳炱悫磙秭瘛襻絷繇躞銎饔髹麇黧鼢鼷。字幕里出现这些字时由系统字体补上，与像素字形不一致。
- `noto-sans-sc-chinese-simplified-400.woff2`、`noto-sans-sc-chinese-simplified-700.woff2` 是 Fontsource 的简体中文子集，不按 GB2312 裁剪，700 字重缺 1046 个 GB2312 生僻字（400 字重没有逐字检查），同样由系统字体补上。
- `anime-kuaile.woff2`、`notebook-wenkai.woff2` 不缺字。
