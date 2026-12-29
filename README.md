# Excalidraw Extensions

A React library of drawing and editing tools for Excalidraw, with a standalone playground that works offline.

- **[Text and math](docs/guide.md#text-and-math)** — Type `\` to preview commands for text styles and handwritten LaTeX formulas.
- **[Radar charts](docs/guide.md#radar-charts)** — Drag points to change values, edit labels in place or paste two columns of data.

**[Try it online](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [Download offline (ZIP)](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.6/excalidraw-extensions-playground-0.1.6.zip) · [Guide](docs/guide.md#quick-start) · [React integration](docs/guide.md#react-integration) · [简体中文](README.zh-CN.md)

[![A confusion matrix and handwritten precision, recall and F1 equations next to an editable radar chart](docs/metrics-en.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

Click the image to try it. Double-click a formula to edit its source. [Example drawing](examples/metrics-en.excalidraw)

<p align="center">
  <img src="docs/completion-en.png" width="336" alt="Command completion with live previews">
  <img src="docs/radar-en.png" width="480" alt="Radar chart with draggable points and the data panel">
</p>

## Usage and compatibility

- **Offline** — Unzip the download and open `index.html`. The editor, fonts and math engine are included. Drawings stay on your device.
- **Native files** — Standard `.excalidraw` files keep the text source and shapes editable. The extensions render the math and enable chart controls.
- **React** — Built on Excalidraw’s public API. Tested with Excalidraw 0.18.1 and React / React DOM 18.3.1.
- **Languages** — English · 简体中文 · 繁體中文 · 日本語. Other languages fall back to English.

[Static hosting](docs/guide.md#static-hosting) · [Development](docs/guide.md#development) · [MIT License](LICENSE)

Third-party libraries and fonts retain their own licenses.
