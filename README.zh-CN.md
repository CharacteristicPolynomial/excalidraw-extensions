# Excalidraw Extensions

**[在线试玩](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [下载离线版（ZIP）](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.6/excalidraw-extensions-playground-0.1.6.zip) · [使用指南](docs/guide.zh-CN.md#快速试用) · [React 接入](docs/guide.zh-CN.md#安装与接入) · [English](README.md)

在 Excalidraw 画布上混排文字和手写公式，直接拖动雷达图顶点调整数据。

[![混淆矩阵、精确率、召回率和 F1 的手写公式，旁边是可编辑的雷达图](docs/metrics.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

点击上图进入试玩页。双击公式就能修改 LaTeX 源码，选中雷达图后可以拖动顶点。[获取示例图纸](examples/metrics.excalidraw)

- **[文字与公式](docs/guide.zh-CN.md#在画布上写公式)**　支持局部文字样式和部分 LaTeX 语法，输入时可预览补全命令。
- **[雷达图](docs/guide.zh-CN.md#编辑雷达图)**　批量修改数值，在标签中使用公式，分别设置网格和数据区的颜色。

<p align="center">
  <img src="docs/completion.png" width="336" alt="输入反斜杠时显示的命令补全与公式预览">
  <img src="docs/radar-editor.png" width="480" alt="雷达图顶点与数据编辑面板">
</p>

## 界面语言

English · 简体中文 · 繁體中文 · 日本語。其他语言下，扩展界面使用英语。

<p align="center">
  <img src="docs/ui-en.png" width="198" alt="English">
  <img src="docs/ui-zh-CN.png" width="198" alt="简体中文">
  <img src="docs/ui-zh-TW.png" width="198" alt="繁體中文">
  <img src="docs/ui-ja-JP.png" width="198" alt="日本語">
</p>

## 项目特性

- **纯本地运行**　离线版内置脚本、字体和排版引擎，无需安装或联网，图纸保留在本机。
- **原生文件格式**　保存为标准 `.excalidraw` 文件，文字源码和图形在原版中仍可编辑。
- **原生编辑体验**　基于 Excalidraw 的公开 API，沿用原生画布的选择和撤销机制。

[静态部署](docs/guide.zh-CN.md#静态部署) · [开发与验证](docs/guide.zh-CN.md#验证) · [MIT 许可证](LICENSE)

第三方库和字体沿用各自的许可证。
