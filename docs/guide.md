# Using Excalidraw Extensions

[Overview](../README.md) · [简体中文](guide.zh-CN.md) · [Markdown](#markdown-and-math) · [Radar charts](#radar-charts) · [Annotations](#annotations) · [React](#react-integration)

## Quick start

Open the [live demo](https://characteristicpolynomial.github.io/excalidraw-extensions/) and double-click the note to edit the Markdown behind the equations. Select the radar chart and drag a point. To try your own content, [start with a blank canvas](https://characteristicpolynomial.github.io/excalidraw-extensions/?blank=1) and click the four-square **Extension tools** button beside the toolbar.

The live demo follows your browser language. While you edit Markdown or radar data, the tool name appears in light gray handwriting in the current interface language. It stays out of the drawing.

Use **Open** and **Save to…** in the top-left menu for `.excalidraw` files. Save before reloading. The site can reopen an earlier manual browser save, but does not autosave your changes.

### Offline playground

Download `excalidraw-extensions-playground-0.1.8.zip` from [v0.1.8](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/tag/v0.1.8), extract it and open `index.html`. The editor, fonts and math engine run offline from the first launch. Use **Import** to open an example from the ZIP’s `examples/` folder.

[Classification metrics](../examples/metrics-en.excalidraw) · [Chinese example](../examples/metrics.excalidraw) · [Math](../examples/formulas.excalidraw) · [Radar chart](../examples/radar.excalidraw)

**Save locally** replaces the last manual save in this browser. **Reopen** restores that copy. **Import** replaces the canvas without overwriting the local save. **Export** a file before clearing browser storage, moving the HTML file or switching devices.

The offline and development playgrounds have a language selector in the footer. It changes the interface and the default labels on new charts. Existing drawings keep their text.

## Markdown and math

1. Choose **Extension tools → Markdown** and click a blank spot on the canvas.
2. Type or paste a note in Excalidraw’s text editor. Try the example below.
3. Click a blank area outside the text or press Ctrl+Enter (⌘+Enter on Mac). The entire note becomes one hand-drawn SVG with a transparent background. Move, resize or reorder it like any other image.
4. Double-click the note to edit its source. While editing, use the native style panel to change the note’s color and font size.

```markdown
## A circle of radius $r$

- [x] Measure the **radius**
- [ ] Calculate the area

| Quantity | Formula |
| --- | --- |
| Diameter | $2r$ |
| Area | $\pi r^2$ |

$$
A = \int_0^r 2\pi x\,dx = \pi r^2
$$
```

Headings, emphasis, strikethrough, quotes, lists, tasks, tables, dividers and code blocks share the same layout. Edit `[ ]` or `[x]` in the source to change a task. Link labels are underlined, images show their alt text and HTML appears as text. The renderer never follows links or downloads remote content.

### Equations and completion

Use `$…$` or `\(…\)` for inline math and `$$…$$` or `\[…\]` for display math. Put each `$$` on a separate line for a multiline block. For example, `The slope is $\frac{\Delta y}{\Delta x}$` mixes prose with a fraction. The book icon opens **Extension help** with searchable commands and examples.

Type `\` and a few letters while editing Markdown. Arrow keys select a suggestion, Enter or Tab inserts it, and Tab moves through its arguments. Esc closes the suggestions. Inserting a math command in prose adds the delimiters. Suggestions pause during input method composition.

MathJax handles a subset of LaTeX, including fractions, roots, matrices, aligned equations, colors and `\text{…}` inside math. If a formula fails to parse, its source appears in red and the editor reports the first error’s line. Double-click the note to correct it.

### Existing drawings

**T** creates ordinary Excalidraw text. A native label such as `Area is $\pi r^2$` keeps its dollar signs. Radar labels also display their literal text. Opening an older drawing leaves the elements as saved.

To format existing text, double-click the text element and copy its contents. Finish editing, choose **Extension tools → Markdown**, click a blank spot and paste. The original text stays in place. You can also add a separate Markdown note beside a radar chart to explain its labels.

For drawings from earlier versions, rewrite the old text-style commands in prose by hand. Keep supported formulas inside their existing delimiters.

| Old text style | Markdown |
| --- | --- |
| `\textbf{Result}` | `**Result**` |
| `\emph{Assumption}` or `\textit{Assumption}` | `*Assumption*` |
| `\texttt{count}` | `` `count` `` |
| `\sout{old}` | `~~old~~` |

### Sharing and editing

Save the **.excalidraw** file to share the formatted drawing and keep its source. The original editor displays the SVG, chart shapes and pen strokes even without the extension. The extension reads the source stored on the Markdown image. An exported picture alone does not carry the editable scene.

Double-click editing applies to an intact Markdown image made by this extension. Unlock and ungroup it, remove bindings, and undo any cropping, flipping or rotation before editing. Moving and resizing are supported. A scene saved while editing can contain a native text draft. In that case, reopen the text and finish editing to render it.

## Radar charts

Choose **Extension tools → Radar chart** and drag from one corner to the opposite corner, just as you would draw a rectangle. A click or a drag with a short side of 16 scene units or less leaves the canvas unchanged and the tool ready to draw.

1. A thin outline appears first. As you drag, the preview shows the hand-drawn grid, fill and labels. Hold **Shift** for a square box and a regular polygon.
2. Release to place the chart. It stays selected with its handles visible. Press **Esc** before releasing to cancel without adding an undo step.

The outer grid vertices lie on an ellipse inscribed in the box. Labels and scores sit outside the grid and keep their proportions. Every new chart uses Excalidraw’s medium font size **M (20)** regardless of chart size. Change it in the left style panel.

- Click empty canvas to hide the handles. Click a label or anywhere inside the frame to select the chart again.
- Drag a point to change a score. Release to commit or press Esc to cancel. If several points meet at zero, edit their numbers separately.
- Click a label or number on the selected chart to edit it in place. Enter commits, Tab advances and Esc cancels.

**Double-click inside the chart** on the grid, the data area or a gap between lines. The entire chart temporarily becomes a native text draft in the same spot. Enter a name and score on each line or paste two columns from a spreadsheet. A space or tab before the final number separates it from the name.

```text
Accuracy 90
Response time 80
F1 score 65
Coverage 70
```

Use 3–12 dimensions with integer scores from 0 to 100. The first row starts at the top and the rest follow clockwise. Add, delete or move entire lines to change the axes. Click outside the text or press Ctrl+Enter (⌘+Enter on Mac) to redraw the chart in one undo step. Esc restores the original chart.

If you save during an edit, the file may contain the draft. In a shared editor, others may see that text too. After importing a draft, double-click it and finish editing to rebuild the chart with its saved settings and size. Individual element IDs and custom styles may change.

Use Excalidraw’s left style panel to change the chart’s appearance. **Stroke** controls the frame, grid and labels. **Background** controls the data outline, markers, values and fill. Pale colors get darker outlines for contrast. Transparent removes the fill and uses the stroke throughout. Rounded corners switch the grid to concentric ellipses, or circles for a square box. The data points stay connected by straight lines.

New charts have four grid levels and show scores. Existing charts keep their saved appearance, including the number of levels and whether scores are visible.

## Annotations

Choose **Extension tools → Annotate** to start with a red pen. In the lower-left corner, the buttons to the right of **Undo** and **Redo** change with the active tool. While annotating, use them to switch between **Pen** and **Highlighter**, clear marks or finish. Adjust color, stroke width and opacity in Excalidraw’s left style panel.

- Click **Clear mine** to remove your marks from the current page session. Open the adjacent dropdown and choose **Clear all annotations** to include other authors’ eligible marks. Undo either action in one step with Ctrl+Z or ⌘+Z.
- Click the **Finish annotating** icon, press Esc or switch tools to exit. Your marks stay on the drawing.
- Ordinary freehand strokes stay in place. Clearing skips locked, grouped or bound marks and marks inside locked frames.
- The marks are part of the drawing and appear in saved files and exports. For a clean copy, clear them, export, then undo. In a shared editor, the host may also sync the removal.
- **Clear mine** uses a random identifier held in memory. Copies keep the original marker. After a reload, use **Clear all annotations** to remove older marks.

The playground has no collaboration service. A host decides which strokes and deletions other participants see. Selective clearing requires the host to retain the strokes’ `customData`.

## Static hosting

Serve the extracted ZIP as a static website to share the editor by URL. Browser saves stay local to each visitor. Share a specific drawing as an `.excalidraw` file.

| Build command | Output |
| --- | --- |
| `npm run build:offline` | `offline-dist/` with scripts, styles, fonts and math bundled in `index.html` |
| `npm run build:offline -- --gallery` | `.local/gallery-dist/` with a prefilled English or Chinese example and no playground footer |
| `npm run build` | `playground-dist/` for split hosting and `dist/` for the React library |

The gallery first looks for an earlier local save. Otherwise, Chinese interfaces start with the Chinese example and other languages start with English. Append `?blank=1` for a blank canvas.

An online visit downloads the page. The offline build restricts network resources, so online libraries and embeds may be unavailable. Native external links can still open outside the page. For split hosting, serve the entire playground at the site root, including `assets/` and `fonts/`. Excalidraw may try a CDN if local font loading fails.

## React integration

Place the `.tgz` from the release in the app directory. Skip the peer dependencies below if the app already provides these exact versions.

```sh
npm install react@18.3.1 react-dom@18.3.1 @excalidraw/excalidraw@0.18.1 ./excalidraw-extensions-0.1.8.tgz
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

The package ships ESM and TypeScript declarations. Import the CSS separately. Keep the overlay beside the editor inside the same positioned container.

| Hook option | Purpose |
| --- | --- |
| `api` | Excalidraw’s imperative API, initially `null` |
| `readOnly` | Match the editor’s view mode. The drawing stays visible and extension controls are disabled. |
| `autocomplete` | Defaults to `true`. Set to `false` to disable command suggestions in Markdown. |
| `sidebar` | Defaults to `false`. Set to `true` and render `{ext.sidebar}` inside `<Excalidraw>` from the first render for the alternate sidebar with library and search. |

Keep `renderTopRightUI` in both modes. It accepts Excalidraw’s usual arguments and can share the slot with existing controls. The toolbar button assumes the 0.18.1 default toolbar width. The hook subscribes to public change and pointer events and cleans up on unmount.

Each canvas follows Excalidraw’s `langCode`. English, Simplified Chinese, Traditional Chinese and Japanese are included. Other languages fall back to English. Use `src/i18n/locales/en.ts` as the template for new translations and register them in `src/i18n/index.ts`.

The extension runs locally. The host controls storage, sync and asset delivery. For offline use, serve Excalidraw’s `dist/prod/fonts` at `/fonts` and set `window.EXCALIDRAW_ASSET_PATH = "/"` before loading the editor. See `vite.config.ts` and `playground/index.html`.

## Scene format and limitations

All three tools use `customData.excalidrawExtensions` with `schemaVersion: 1`. Preserve the complete scene, including its `files` collection.

- **Markdown** uses a native `image` whose `fileId` points to a transparent SVG. Its metadata stores `kind: "markdown"`, `source`, `options` and the original rendered `width` and `height`. During editing the same ID identifies a native `text` element with `role: "source"` and the input in `originalText`. Each note accepts up to 8,192 UTF-16 code units. Large layouts can reach the size limits first.
- **Appearance** follows a single hand-drawn style. New and re-rendered notes always set `options.hand` to `true`. Earlier preview files may contain `false`. Opening such a file preserves the saved SVG. Editing the note and rendering it again applies the hand-drawn style.
- **Fonts** use bundled outlines from Excalifont and Xiaolai SC for handwriting and Cascadia Code for code. Characters outside these subsets use system fonts and can look different on another device. Equations use Formel with CuteNote when supported and fall back to MathJax SVG.
- **Radar charts** use a flat group of native shapes. Members have `kind: "radar"` and a role. The data polygon stores the configuration. Axes are indexed clockwise from the top. Labels accept up to 40 UTF-16 code units. Grids have 1–8 levels.
- **Radar drafts** use a native `text` element. Its `customData.excalidrawExtensions` stores `kind: "radar"`, `schemaVersion: 1`, `role: "source"`, the chart settings in `config` and the horizontal and vertical radii in `radii`.
- **Chart editing** requires a complete group whose geometry matches its data. Set the aspect ratio when drawing the chart. Moving or uniformly scaling the group keeps it editable. Native stretching and rotation are unsupported. Ungrouping, locking, missing members or inconsistent metadata can also disable controls. Undo the change and select the complete group to restore them.
- **Annotations** are native `freedraw` elements tagged with `kind: "annotation"`, a `brush` of `pen` or `highlighter` and a random 32-character hexadecimal `owner`. The owner filters marks. The host controls permissions. Clearing ignores malformed or unknown records.

## Development

The declared and tested versions are React and React DOM 18.3.1 with Excalidraw 0.18.1. Browser checks target Edge. Other editor versions, browsers and server-side rendering are unverified.

With Node.js and npm installed, run `npm ci` and `npm run dev`. Open the printed address, normally `http://127.0.0.1:5177/`. Use `?plain=1` for the original editor or `?sample=1` to load a radar chart when there is no local save. `npm run try:pack` starts a separate app using a fresh tarball.

Keep `npm run dev` running in another terminal at `http://127.0.0.1:5177/` for both `test:e2e` and `test:native`. The end-to-end suite also accepts `PLAYWRIGHT_BASE_URL` for a different port and `PLAYWRIGHT_CHANNEL` for another installed browser channel.

```sh
npm run typecheck
npm test
npm run test:e2e
npm run test:native
npm run build
npm run build:offline
npm run test:offline
npm run build:offline -- --gallery
node tests/gallery.mjs
npm pack
npm run test:pack
```

To add another grouped component, define its data validation and geometry under `src/`. Use `defineExtension` in `src/core/extensions.tsx` to supply a title, icon, `create`, `recognize`, `Editor` and optional `pick`.

The drag preview and final placement share `create`. It receives the box center and `{ width, height }` in scene units. Return the native elements without writing to the scene. The extension commits them on release and selects the new group.

Register the component in `src/index.tsx`, give it a distinct `kind` and merge changes into the latest scene through `commit`. Test placement, cancellation, copying, ungrouping, undo and file round trips.
