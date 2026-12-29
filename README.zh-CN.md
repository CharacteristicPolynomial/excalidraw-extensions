# Excalidraw Extensions

为 Excalidraw 增加绘图和编辑工具的 React 组件库，附带可离线运行的独立画布。

- **[文字与公式](docs/guide.zh-CN.md#命令补全)**　在文字框里输入 `\`，预览并补全命令，设置文字样式或插入手写 LaTeX 公式。
- **[雷达图](docs/guide.zh-CN.md#编辑雷达图)**　拖动顶点调整数值，点击标签改名，或粘贴两列数据批量更新。

**[在线试玩](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [下载离线版（ZIP）](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.6/excalidraw-extensions-playground-0.1.6.zip) · [使用指南](docs/guide.zh-CN.md#快速试用) · [React 接入](docs/guide.zh-CN.md#安装与接入) · [English](README.md)

[![混淆矩阵、精确率、召回率和 F1 的手写公式，旁边是可编辑的雷达图](docs/metrics.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

点击上图进入试玩页，双击公式即可编辑源码。[获取示例图纸](examples/metrics.excalidraw)

<p align="center">
  <img src="docs/completion.png" width="336" alt="输入反斜杠时显示的命令补全与公式预览">
  <img src="docs/radar-editor.png" width="480" alt="雷达图顶点与数据编辑面板">
</p>

## 使用与兼容性

- **离线使用**　解压后双击 `index.html`。编辑器、字体和排版引擎都在包内，图纸保留在本机。
- **原生文件**　标准 `.excalidraw` 文件保留可编辑的文字源码和图形。加载扩展后即可查看公式排版、使用雷达图控件。
- **React 接入**　基于 Excalidraw 公开 API，已实测 Excalidraw 0.18.1 和 React、React DOM 18.3.1。
- **界面语言**　English · 简体中文 · 繁體中文 · 日本語。其他语言下，扩展界面使用英语。

[静态部署](docs/guide.zh-CN.md#静态部署) · [开发与验证](docs/guide.zh-CN.md#验证) · [MIT 许可证](LICENSE)

第三方库和字体沿用各自的许可证。
