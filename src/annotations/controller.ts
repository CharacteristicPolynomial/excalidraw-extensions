import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { Elements } from "../core/extensions"
import { annotationIds, brushes, clearable, localOwner, type Annotation, type Brush } from "./model"

type Style = Pick<AppState, "currentItemStrokeColor" | "currentItemStrokeWidth" | "currentItemOpacity" |
  "currentItemBackgroundColor" | "currentItemFillStyle">
type Palette = Style & { brush: Brush; hidden: boolean; mine: number; total: number }

function preset(brush: Brush): Style {
  const { color, width, opacity } = brushes[brush]
  return { currentItemStrokeColor: color, currentItemStrokeWidth: width, currentItemOpacity: opacity,
    currentItemBackgroundColor: "transparent", currentItemFillStyle: "hachure" }
}

function styleOf({ currentItemStrokeColor, currentItemStrokeWidth, currentItemOpacity,
  currentItemBackgroundColor, currentItemFillStyle }: Style): Style {
  return { currentItemStrokeColor, currentItemStrokeWidth, currentItemOpacity,
    currentItemBackgroundColor, currentItemFillStyle }
}

function counts(elements: Elements) {
  const ids = annotationIds(elements)
  let mine = 0
  for (const owner of ids.values()) if (owner === localOwner()) mine++
  return { mine, total: ids.size }
}

export function createAnnotations(api: ExcalidrawImperativeAPI, focus: () => void) {
  const listeners = new Set<() => void>()
  const styles = { pen: preset("pen"), highlighter: preset("highlighter") }
  let palette: Palette | null = null
  let previous: Style | null = null
  let counted: Elements | null = null
  let connected = false

  function publish(next: Palette | null) {
    palette = next
    listeners.forEach(fn => fn())
  }
  function apply(appState: Style) {
    api.updateScene({ appState, captureUpdate: CaptureUpdateAction.NEVER })
  }
  function finish(select: boolean) {
    if (!previous) return
    const restore = previous
    previous = null
    counted = null
    publish(null)
    if (select && api.getAppState().activeTool.type === "freedraw") api.setActiveTool({ type: "selection" })
    apply(restore)
  }
  function sync(elements: Elements, state: AppState) {
    if (!palette) return
    if (state.viewModeEnabled || state.activeTool.type !== "freedraw") {
      // Let the native tool switch finish before restoring the drawing defaults.
      const current = palette
      queueMicrotask(() => {
        if (connected && palette === current) finish(false)
      })
      return
    }
    const hidden = !!(state.openDialog || state.openSidebar || state.contextMenu)
    // No scans while sampling points. Recount on finalized scene changes.
    const { mine, total } = !state.newElement && counted !== elements ? counts(elements) : palette
    if (!state.newElement) counted = elements
    if (state.currentItemStrokeColor === palette.currentItemStrokeColor &&
        state.currentItemStrokeWidth === palette.currentItemStrokeWidth &&
        state.currentItemOpacity === palette.currentItemOpacity &&
        state.currentItemBackgroundColor === palette.currentItemBackgroundColor &&
        state.currentItemFillStyle === palette.currentItemFillStyle &&
        palette.hidden === hidden && palette.mine === mine && palette.total === total) return
    const brush = palette.brush
    styles[brush] = styleOf(state)
    publish({ ...styles[brush], brush, hidden, mine, total })
  }
  function drawing() {
    const state = api.getAppState()
    return connected && palette && !state.viewModeEnabled && state.activeTool.type === "freedraw"
  }
  function change(brush: Brush) {
    if (!palette || !drawing() || api.getAppState().newElement) return
    focus()
    publish({ ...palette, ...styles[brush], brush, hidden: false })
    apply(styles[brush])
  }
  function start() {
    const state = api.getAppState()
    if (!connected || previous || state.viewModeEnabled || state.newElement) return
    focus()
    previous = styleOf(state)
    counted = api.getSceneElements()
    publish({ ...styles.pen, brush: "pen", hidden: false, ...counts(counted) })
    api.setActiveTool({ type: "freedraw" })
    apply(styles.pen)
  }
  function connect() {
    connected = true
    const off = api.onPointerDown((tool, _, event) => {
      if (tool.type !== "freedraw" || event.button !== 0 || !event.isPrimary || !palette || !drawing()) return
      const mode = previous
      const brush = palette.brush
      // 0.18.1 publishes newElement after its pointer-down handler. Only tag
      // this local stroke, never infer authorship from scene order or color.
      queueMicrotask(() => {
        if (!drawing() || previous !== mode) return
        const stroke = api.getAppState().newElement
        if (stroke?.type !== "freedraw" || stroke.customData?.excalidrawExtensions != null) return
        const elements = api.getSceneElementsIncludingDeleted()
        if (!elements.some(e => e === stroke)) return
        const tag: Annotation = { kind: "annotation", schemaVersion: 1, owner: localOwner(), brush }
        const tagged = newElementWith(stroke, { customData: { ...stroke.customData, excalidrawExtensions: tag } })
        // The scene and native pen must keep the same object through pointer-up.
        // Let native finalize commit the points and tag together, once.
        api.updateScene({
          elements: elements.map(e => e === stroke ? tagged : e),
          appState: { newElement: tagged },
          captureUpdate: CaptureUpdateAction.EVENTUALLY,
        })
      })
    })
    return () => {
      connected = false
      off()
      finish(true)
    }
  }
  function clear(mine: boolean) {
    if (!drawing() || api.getAppState().newElement) return
    focus()
    const scene = api.getSceneElementsIncludingDeleted()
    const ids = clearable(scene, mine ? localOwner() : undefined)
    if (!ids.size) return
    api.updateScene({
      elements: scene.map(e => ids.has(e.id) ? newElementWith(e, { isDeleted: true }) : e),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    })
  }
  return {
    start, sync, connect, change, clear,
    done() {
      if (!drawing() || api.getAppState().newElement) return
      focus()
      finish(true)
    },
    read: () => palette,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
  }
}
