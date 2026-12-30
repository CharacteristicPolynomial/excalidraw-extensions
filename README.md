# Excalidraw Extensions

A React library that adds drawing and editing tools to Excalidraw. Try them on a standalone canvas or add them to your own app.

- **[Markdown and math](docs/guide.md#markdown-and-math)** · Turn notes, tables and LaTeX equations into a hand-drawn SVG. Double-click to edit the source.
- **[Radar charts](docs/guide.md#radar-charts)** · Click to select, drag a point to change a score or double-click inside the chart to edit all rows.
- **[Annotations](docs/guide.md#annotations)** · Circle a detail or highlight a passage during a presentation. Clear your marks in one step.

**[Try it online](https://characteristicpolynomial.github.io/excalidraw-extensions/)** · [Download offline (ZIP)](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/download/v0.1.7/excalidraw-extensions-playground-0.1.7.zip) · [Guide](docs/guide.md#quick-start) · [React integration](docs/guide.md#react-integration) · [简体中文](README.zh-CN.md)

[![A Markdown note with handwritten equations for classification metrics next to an editable radar chart](docs/metrics-en.png)](https://characteristicpolynomial.github.io/excalidraw-extensions/)

[Open the example drawing](examples/metrics-en.excalidraw) · [Start with a blank canvas](https://characteristicpolynomial.github.io/excalidraw-extensions/?blank=1)

## How it works

Open **Extension tools** beside the toolbar. Choose **Markdown**, **Radar chart** or **Annotate**.

Click a blank spot to write Markdown. To draw a radar chart, drag out a rectangle and watch the preview. Hold Shift for a square. Release to show the handles, then double-click inside the chart to edit its data.

**T** keeps Excalidraw’s usual text behavior. To format existing text, copy it into a new Markdown note. [Working with older drawings](docs/guide.md#existing-drawings)

Finish editing and save as `.excalidraw` to keep the Markdown source, chart data and annotations together. The original editor can display the formatted drawing. If you save mid-edit, reopen the file with the extension and double-click any text draft to finish editing.

The offline ZIP includes the editor, fonts and math engine. Unzip it and open `index.html`. All three tools run locally.

## Compatibility

- Tested with Excalidraw 0.18.1, React 18.3.1 and React DOM 18.3.1.
- English · 简体中文 · 繁體中文 · 日本語. Other languages fall back to English.

[Static hosting](docs/guide.md#static-hosting) · [Development](docs/guide.md#development) · [MIT License](LICENSE)

Third-party libraries and fonts retain their own licenses.
