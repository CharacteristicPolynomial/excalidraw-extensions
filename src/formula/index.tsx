import { sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import { useLayoutEffect, useRef, useState } from "react"
import type { Elements } from "../core/extensions"
import { prepareText, RenderedText, type LayerItem } from "../text"
import { ErrorTip } from "./ErrorTip"
import { Grid, SceneSlice, useComposition } from "./composite"

// Keep source, styles, editing and history native. Only fit the selection
// rectangle after layout. Read-only scenes never receive geometry updates.
export function MathLayer({ api, readOnly }: { api: ExcalidrawImperativeAPI; readOnly: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<LayerItem[]>([])
  const [fontsVersion, setFontsVersion] = useState(0)
  useLayoutEffect(() => {
    let previous = ""
    let revisions: { id: string; version: number; nonce: number; deleted: boolean }[] = []
    const sources = new Map<string, ReturnType<typeof prepareText>>()
    function sync(elements: Elements, state: AppState) {
      const next: LayerItem[] = []
      const seen = new Set<string>()
      let index = -1
      for (const element of elements) {
        if (element.isDeleted) continue
        ++index
        if (element.type !== "text" || element.opacity === 0) continue
        const text = element.originalText || element.text
        if (!text || (!text.includes("$") && !text.includes("\\"))) continue
        seen.add(element.id)
        if (state.isLoading) continue
        const editing = state.editingTextElement?.id === element.id
        const point = sceneCoordsToViewportCoords({ sceneX: element.x, sceneY: element.y }, state)
        const x = point.x - state.offsetLeft
        const y = point.y - state.offsetTop
        const zoom = state.zoom.value
        const reach = (element.width + element.height) * zoom
        if (x + reach < 0 || y + reach < 0 || x - reach > state.width || y - reach > state.height) continue
        const source = prepareText(element, editing, sources.get(element.id))
        sources.set(element.id, source)
        if (source.layout && (source.layout.render || source.layout.invalid)) next.push({ element, layout: source.layout, x, y, zoom, index })
      }
      for (const id of sources.keys()) if (!seen.has(id)) sources.delete(id)
      // Native objects can be mutated in place during gestures. Compare values.
      const signature = !next.length ? "" : [
        state.scrollX, state.scrollY, state.offsetLeft, state.offsetTop, state.zoom.value,
        state.width, state.height, state.theme, state.viewBackgroundColor, state.gridModeEnabled,
        state.gridSize, state.gridStep, state.isResizing, state.isRotating, state.selectedElementsAreBeingDragged,
        state.editingTextElement?.id, state.viewModeEnabled, state.openDialog?.name,
      ].join(":")
      const changed = next.length && (elements.length !== revisions.length || elements.some((e, i) => {
        const old = revisions[i]
        return e.id !== old.id || e.version !== old.version || e.versionNonce !== old.nonce || e.isDeleted !== old.deleted
      }))
      if (changed || signature !== previous) {
        if (changed) revisions = elements.map(e => ({
          id: e.id, version: e.version, nonce: e.versionNonce, deleted: e.isDeleted,
        }))
        else if (!next.length) revisions = []
        previous = signature
        setItems(next)
      }
    }
    const off = api.onChange(sync)
    const refreshFonts = () => setFontsVersion(n => n + 1)
    document.fonts?.addEventListener("loadingdone", refreshFonts)
    sync(api.getSceneElements(), api.getAppState())
    return () => {
      document.fonts?.removeEventListener("loadingdone", refreshFonts)
      off()
    }
  }, [api])

  const slices = useComposition(root, api, items, fontsVersion, readOnly)
  if (!items.length) return null
  const state = api.getAppState()
  const tips = !readOnly && !state.viewModeEnabled && !state.openDialog
  const hasError = tips && items.some(i => i.layout.invalid && !i.element.locked)
  return <div className="xee-formulas notranslate" translate="no">
    <div ref={root} className="xee-math-layer" aria-hidden="true" style={{
      backgroundColor: state.viewBackgroundColor,
      filter: state.theme === "dark" ? "invert(93%) hue-rotate(180deg)" : undefined,
    }}>
      <Grid state={state} />
      {slices.map(slice => <SceneSlice key={"slice-" + slice.index} api={api} slice={slice} zoom={state.zoom.value} />)}
      {items.map(item => item.layout.render &&
        <RenderedText key={item.element.id} {...item} fontsVersion={fontsVersion} tips={tips} />)}
    </div>
    {hasError && <>
      {items.map(item => !item.layout.render && !item.element.locked &&
        <RenderedText key={item.element.id} {...item} fontsVersion={fontsVersion} tips />)}
      <ErrorTip theme={state.theme} editing={state.editingTextElement?.id} />
    </>}
  </div>
}
