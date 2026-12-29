# Using Excalidraw Extensions

[Overview](../README.md) · [简体中文](guide.zh-CN.md)

## Quick start

Open the [live demo](https://characteristicpolynomial.github.io/excalidraw-extensions/) or [start with a blank canvas](https://characteristicpolynomial.github.io/excalidraw-extensions/?blank=1). Double-click a formula to see the source, or select the radar chart and drag a point.

The live demo shows Excalidraw with the extensions and follows your browser language. Use **Open** and **Save to…** in the top-left menu for `.excalidraw` files. Save your work before reloading. The demo can reopen a previous manual browser save, but it does not autosave edits.

### Offline playground

Download the playground ZIP from [v0.1.6](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/tag/v0.1.6), extract it and open `index.html`. It runs offline from the first launch. Use **Import** to open the [English example](../examples/metrics-en.excalidraw) or the Chinese example bundled in the ZIP at `examples/metrics.excalidraw`.

**Save locally** replaces the last saved drawing in this browser. **Reopen** restores that copy. **Import** replaces the current canvas without overwriting the local save. Use **Export** for a durable backup, especially before moving the HTML file, clearing browser storage or switching devices.

The v0.1.6 ZIP and development playground also include a footer for switching between English, Simplified Chinese, Traditional Chinese and Japanese. This changes the interface and default labels for new charts. Existing drawings keep their text.

### Sharing drawings

Anyone can open a standard `.excalidraw` file in the original editor. They will see native shapes and editable text source. To see formatted math and use the radar controls, open it in this playground or an app with the extension installed. Importing a drawing into excalidraw.com does not install the extension.

## Text and math

Press **T**, click the canvas and enter text. Double-click to edit the original source. The same syntax works in radar labels.

```text
Area is $\pi r^2$ and diameter is $2r$
\textbf{Result} under the \emph{assumption} $x>0$
\textcolor{#1971c2}{\underline{New}} and \sout{old}
$$\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\textcolor{#6741d9}{\pi}}$$
\[\begin{pmatrix}1&2\\3&4\end{pmatrix}\]
```

- Outside math, use `\emph`, `\textbf`, `\textit`, `\texttt`, `\underline`, `\sout` and `\textcolor`. Styles can nest up to 12 levels.
- Wrap inline expressions in `$…$` or `\(…\)`. Use `$$…$$` or `\[…\]` for multiline expressions. The book icon opens a searchable command reference with examples.
- Choose Excalifont or Virgil for handwritten math. Uncolored text follows the stroke color. Invalid expressions keep their source so you can fix them in place.
- The supported subset uses MathJax’s base, ams, color and textmacros modules. Each text element can contain up to 4,096 UTF-16 code units and 64 runs. Longer input stays as source.

### Command completion

Type `\` and a few letters. Capitalization helps distinguish `\gamma` from `\Gamma`. The menu shows the command and its preview. Selecting a math command in plain text adds the delimiters for you.

| Key | Action |
| --- | --- |
| ↑ / ↓ | Select a suggestion |
| Enter or Tab | Insert the selected suggestion |
| Tab after insertion | Move through arguments, then past the final brace of the current command |
| Esc | Dismiss suggestions |
| Ctrl+Enter or ⌘+Enter | Finish editing without accepting a suggestion |

For example, after entering the denominator in `\frac{1}{2}`, press Tab to continue with `+1`. Nested commands exit one level at a time. Completion pauses during input method composition.

## Radar charts

Open the four-square button beside the toolbar and choose **Radar chart**. Drag a vertex to change a score, or select the chart and click a label or number to edit it. Press Esc to cancel a drag. Click the chart again to reopen a closed panel.

Paste two columns into the panel, one dimension per line. The final space or tab separates the label from its value.

```text
Accuracy 90
Response time 80
$F_1$ score 65
Coverage 70
```

Use 3–12 dimensions with integer scores from 0 to 100. The first row starts at the top and the rest follow clockwise. Reorder lines to reorder axes. A valid draft previews immediately. Blur the field or press Ctrl+Enter (⌘+Enter on Mac) to commit a single undo step. Esc discards the draft.

**Stroke** sets the frame, grid and labels. **Background** sets the data outline, markers, values and fill. Pale colors get darker outlines for contrast. Transparent removes the fill and uses the stroke throughout. Switch the corner style to change between polygonal and circular grids.

## Static hosting

Serve the extracted ZIP as a static website to share the editor by URL. Each browser stores its own drawings. The playground has no synchronization service.

- `npm run build:offline` creates `offline-dist/`. The HTML embeds scripts, styles, fonts and the math engine. Its resource policy restricts online libraries and embeds. External links can still open outside the page.
- `npm run build:offline -- --gallery` creates a prefilled demo in `.local/gallery-dist/`. It opens the local save if present. Otherwise, Chinese interfaces start with the Chinese drawing and other interfaces start with the English one. Append `?blank=1` to open a blank canvas.
- `npm run build` creates `playground-dist/` and the React library in `dist/`. Serve all of `playground-dist/` at the site root, including `assets/` and `fonts/`. The browser downloads assets on demand and Excalidraw may try a CDN if font loading fails.

Hosted pages require an initial download. Math layout, suggestions and chart editing run in the browser. In other applications the host controls storage, synchronization and asset loading.

## React integration

Place the release tarball in the project directory. Skip the peer dependencies below if the app already provides those exact versions.

```sh
npm install react@18.3.1 react-dom@18.3.1 @excalidraw/excalidraw@0.18.1 ./excalidraw-extensions-0.1.6.tgz
```

```tsx
import { useState } from "react"
import { Excalidraw } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { useExcalidrawExtensions } from "excalidraw-extensions"
import "excalidraw-extensions/style.css"

export function Drawing() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [readOnly, setReadOnly] = useState(false)
  const ext = useExcalidrawExtensions({ api, readOnly })
  return (
    <div style={{ position: "relative", height: "100vh" }}>
      <Excalidraw
        excalidrawAPI={setApi}
        viewModeEnabled={readOnly}
        renderTopRightUI={(...args) => (
          <>
            <button onClick={() => setReadOnly(v => !v)}>
              {readOnly ? "Edit" : "View only"}
            </button>
            {ext.renderTopRightUI(...args)}
          </>
        )}
      />
      {ext.overlay}
    </div>
  )
}
```

The package ships ESM and TypeScript declarations. Import its CSS separately. Keep the overlay next to the editor inside the same positioned container.

| Hook option | Purpose |
| --- | --- |
| `api` | Excalidraw’s imperative API, initially `null` |
| `readOnly` | Match the editor’s view mode. Math stays visible. |
| `autocomplete` | Defaults to `true`. Set to `false` to disable suggestions on this canvas. |
| `sidebar` | Defaults to `false`. Set to `true` and render `{ext.sidebar}` inside `<Excalidraw>` from the first render for the alternate sidebar with library and search. |

Keep `renderTopRightUI` in both modes. The toolbar button is positioned for the default 0.18.1 toolbar. The hook subscribes to public change and pointer events and cleans up on unmount. Existing event handlers stay in place.

The extension follows Excalidraw’s `langCode` on each canvas and falls back to English for untranslated languages. To add a translation, follow the typed dictionary in `src/i18n/locales/en.ts` and register the locale in `src/i18n/index.ts`.

For local font delivery, serve the editor package’s `dist/prod/fonts` at `/fonts` and set `window.EXCALIDRAW_ASSET_PATH = "/"` before loading the editor. See `vite.config.ts` and `playground/index.html` for the split build.

## Scene format and limitations

- Text stays in native `text` elements with source in `originalText`. MathJax parses the input. Formel and CuteNote produce handwritten glyphs, with browser MathML or MathJax SVG as fallbacks. The extension positions a preview above the canvas and returns editing to the native text tool.
- Automatic sizing applies to standalone auto-width text. In the original editor and native PNG/SVG exports, the source can be clipped to the rendered width. Double-click in the editor to see the full source.
- A radar chart is a flat group of native shapes. Each member has `customData.excalidrawExtensions` with `kind: "radar"`, `schemaVersion: 1` and a role. The polygon stores the configuration. Axes are indexed clockwise from the top. Labels are limited to 40 UTF-16 code units and grids to 1–8 levels.
- Moving or uniformly scaling a complete chart keeps it editable. Rotation, unequal scaling, ungrouping, locking, missing members or inconsistent metadata can disable radar controls. Undo the change and select the complete group to restore them.
- The supported host versions are React and React DOM 18.3.1 with Excalidraw 0.18.1. Browser checks run on Edge. Other engines and server-side rendering are unverified.

## Development

With Node.js 22.23.2, run `npm ci` and `npm run dev`. Open the printed address, normally `http://127.0.0.1:5177/`. Use `?plain=1` to compare the original editor or `?sample=1` for an example when there is no local save. `npm run try:pack` starts a separate app using a fresh tarball.

Keep the development server running while executing the browser suite. Set `PLAYWRIGHT_BASE_URL` for a different port and `PLAYWRIGHT_CHANNEL` for another installed browser channel.

```sh
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run build:offline
npm run test:offline
npm run build:offline -- --gallery
node tests/gallery.mjs
npm pack
npm run test:pack
```
