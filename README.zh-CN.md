# Excalidraw Extensions

为 Excalidraw 增加绘图和编辑工具的 React 组件库。可以在独立画布上直接使用，也可以接入自己的应用。

- **[Markdown 与公式](docs/guide.zh-CN.md#markdown-与公式)**　把笔记、表格和 LaTeX 公式排成一张手绘 SVG，双击就能改源码。
- **[雷达图](docs/guide.zh-CN.md#编辑雷达图)**　单击选中，拖动顶点改分数，双击图内批量编辑数据。
- **[标注模式](docs/guide.zh-CN.md#标注模式)**　讲解时用画笔圈重点、用荧光笔划线，讲完一键清除自己的标注。

**[在线试玩](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [下载离线版（ZIP）](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.7/excalidraw-extensions-playground-0.1.7.zip) · [使用指南](docs/guide.zh-CN.md#快速试用) · [React 接入](docs/guide.zh-CN.md#安装与接入) · [English](README.md)

[![用 Markdown 排版的分类指标笔记和手写公式，旁边是可编辑的雷达图](docs/metrics.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

[获取示例图纸](examples/metrics.excalidraw) · [从空白画布开始](https://characteristicpolynomial.github.io/excalidraw-extensions/?blank=1)

## 怎么用

点击顶部工具栏旁的四格按钮，打开「增强工具」，选择「Markdown」「雷达图」或「标注模式」。

写 Markdown 时，点画布空白处即可输入。画雷达图时，拖出矩形即可预览，按住 Shift 可画正方形。松手后显示顶点，双击图内编辑数据。

**T** 保持原生文字工具的行为。想给已有的文字排版，把原文复制到新建的 Markdown 笔记中即可。[旧图纸的使用方法](docs/guide.zh-CN.md#旧图纸)

完成编辑后保存为 `.excalidraw` 文件，即可保留 Markdown 源码、雷达图数据和标注。对方用原版 Excalidraw 也能看到排版效果。中途保存的文件可能显示文字草稿，在带扩展的画布上双击草稿即可继续编辑。

离线版包含编辑器、字体和公式排版引擎。解压后双击 `index.html`，第一次打开就能断网使用。

## 兼容性

- 已实测 Excalidraw 0.18.1、React 18.3.1 和 React DOM 18.3.1。
- 界面支持 English、简体中文、繁體中文和日本語，其他语言回退到英语。

[静态部署](docs/guide.zh-CN.md#静态部署) · [开发与验证](docs/guide.zh-CN.md#验证) · [MIT 许可证](LICENSE)

第三方库和字体沿用各自的许可证。
