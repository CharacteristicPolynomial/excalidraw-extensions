# Excalidraw Extensions

**[Try it online](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [Download offline (ZIP)](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.6/excalidraw-extensions-playground-0.1.6.zip) · [Guide](docs/guide.md#quick-start) · [React integration](docs/guide.md#react-integration) · [简体中文](README.zh-CN.md)

Turn inline LaTeX into handwritten equations and edit radar charts directly on the Excalidraw canvas.

[![A confusion matrix and handwritten precision, recall and F1 equations next to an editable radar chart](docs/metrics-en.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

Click the image to try it. Double-click an equation to edit its LaTeX or select the chart and drag a point. [Get the example drawing](examples/metrics-en.excalidraw)

- **[Text and math](docs/guide.md#text-and-math)** — Style individual words and preview commands as you type. Equations use a subset of LaTeX.
- **[Radar charts](docs/guide.md#radar-charts)** — Edit values in bulk, use math in labels and choose separate colors for the grid and data.

<p align="center">
  <img src="docs/completion-en.png" width="336" alt="Command completion with live previews">
  <img src="docs/radar-en.png" width="480" alt="Radar chart with draggable points and the data panel">
</p>

## Interface languages

English · 简体中文 · 繁體中文 · 日本語. The extension falls back to English for other languages.

<p align="center">
  <img src="docs/ui-en.png" width="198" alt="English">
  <img src="docs/ui-zh-CN.png" width="198" alt="简体中文">
  <img src="docs/ui-zh-TW.png" width="198" alt="繁體中文">
  <img src="docs/ui-ja-JP.png" width="198" alt="日本語">
</p>

## Using the extensions

- **Offline** — Unzip the download and open `index.html`. The editor, fonts and math engine are included. Drawings stay on your device.
- **Native files** — Text source and shapes remain editable in standard `.excalidraw` files.
- **Built on Excalidraw** — New tools use the public API and share the editor’s selection and undo history.

[Static hosting](docs/guide.md#static-hosting) · [Development](docs/guide.md#development) · [MIT License](LICENSE)

Third-party libraries and fonts retain their own licenses.
