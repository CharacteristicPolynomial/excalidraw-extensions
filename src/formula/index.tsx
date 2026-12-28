import { FONT_FAMILY, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { Elements } from "../core/extensions"
import { parseMath, type Run } from "./parse"
import { availableFamily, drawHandwrittenPi, useHandwriting } from "./handwriting"
import { typeset } from "./formula"
import { Grid, SceneSlice, useComposition } from "./composite"

type Equation = ReturnType<typeof typeset>
type LayerItem = {
  element: ExcalidrawTextElement
  runs: Run[]
  index: number
  x: number
  y: number
  zoom: number
}

const families = new Map(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]))

// Keep source, styles, editing and history native. Only fit the selection
// rectangle after layout. Read-only scenes never receive geometry updates.
export function MathLayer({ api, readOnly }: { api: ExcalidrawImperativeAPI; readOnly: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<LayerItem[]>([])
  const [fontsVersion, setFontsVersion] = useState(0)
  useLayoutEffect(() => {
    let previous = ""
    let revisions: { id: string; version: number; nonce: number; deleted: boolean }[] = []
    const sources = new Map<string, { text: string; runs: Run[] | null }>()
    function sync(elements: Elements, state: AppState) {
      const next: LayerItem[] = []
      const seen = new Set<string>()
      let index = -1
      for (const element of elements) {
        if (element.isDeleted) continue
        ++index
        if (element.type !== "text" || element.opacity === 0 ||
            element.customData?.excalidrawExtensions?.kind === "radar") continue
        const text = element.originalText || element.text
        if (!text || (!text.includes("$") && !text.includes("\\(") && !text.includes("\\["))) continue
        seen.add(element.id)
        let source = sources.get(element.id)
        if (source?.text !== text) {
          source = { text, runs: parseMath(text) }
          sources.set(element.id, source)
        }
        if (!source.runs) continue
        if (state.editingTextElement?.id === element.id || state.isLoading) continue
        const point = sceneCoordsToViewportCoords({ sceneX: element.x, sceneY: element.y }, state)
        const x = point.x - state.offsetLeft
        const y = point.y - state.offsetTop
        const zoom = state.zoom.value
        const reach = (element.width + element.height) * zoom
        if (x + reach < 0 || y + reach < 0 || x - reach > state.width || y - reach > state.height) continue
        next.push({ element, runs: source.runs, x, y, zoom, index })
      }
      for (const id of sources.keys()) if (!seen.has(id)) sources.delete(id)
      // Native objects can be mutated in place during gestures. Compare values.
      const signature = !next.length ? "" : [
        state.scrollX, state.scrollY, state.offsetLeft, state.offsetTop, state.zoom.value,
        state.width, state.height, state.theme, state.viewBackgroundColor, state.gridModeEnabled,
        state.gridSize, state.gridStep, state.isResizing, state.isRotating, state.selectedElementsAreBeingDragged,
        state.editingTextElement?.id, state.viewModeEnabled,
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
  return <div ref={root} className="xee-math-layer" aria-hidden="true" style={{
    backgroundColor: state.viewBackgroundColor,
    filter: state.theme === "dark" ? "invert(93%) hue-rotate(180deg)" : undefined,
  }}>
    <Grid state={state} />
    {slices.map(slice => <SceneSlice key={"slice-" + slice.index} api={api} slice={slice} zoom={state.zoom.value} />)}
    {items.map(item => <MathText key={item.element.id} {...item} fontsVersion={fontsVersion} />)}
  </div>
}

function MathText({ element, runs, x, y, zoom, index, fontsVersion }: LayerItem & { fontsVersion: number }) {
  const font = families.get(element.fontFamily) ?? "Excalifont"
  const hand = font === "Excalifont" || font === "Virgil"
  const layout = useMemo(() => {
    if (runs.length > 64) return null
    try {
      return runs.map(run => run.kind === "text" ? run.value :
        typeset(run.value, runs.length === 1 || run.display))
    } catch {
      // A malformed formula must never obscure the original text.
      return null
    }
  }, [runs])
  const family = useMemo(() => availableFamily(font, element.text), [font, element.text, fontsVersion])
  if (!layout) return null
  const { width, height, angle, fontSize, textAlign, opacity, strokeColor, lineHeight } = element
  return <div className="xee-math" data-source={element.text} data-text-id={element.id} style={{
    left: x + width * (zoom - 1) / 2, top: y + height * (zoom - 1) / 2,
    width, height, fontSize, fontFamily: family, lineHeight, zIndex: index,
    justifyContent: textAlign === "center" ? "center" : textAlign === "right" ? "flex-end" : "flex-start",
    transform: "scale(" + zoom + ") rotate(" + angle + "rad)",
  }}>
    <div style={{
      textAlign: textAlign === "right" || textAlign === "center" ? textAlign : "left",
      color: strokeColor, opacity: opacity / 100,
      width: element.autoResize ? "max-content" : "100%",
      whiteSpace: element.autoResize ? "pre" : "pre-wrap",
    }}>
      {layout.map((run, i) => typeof run === "string" ? run :
        <Glyphs key={i} equation={run} hand={hand} font={font} fontsVersion={fontsVersion} />)}
    </div>
  </div>
}

const Glyphs = memo(function Glyphs({ equation, hand, font, fontsVersion }: {
  equation: Equation; hand: boolean; font: string; fontsVersion: number
}) {
  const host = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const root = host.current!
    const parsed = new DOMParser().parseFromString(equation.svg, "image/svg+xml")
    const svg = parsed.documentElement
    if (svg.localName !== "svg") return
    if (hand) drawHandwrittenPi(svg)
    root.replaceChildren(document.importNode(svg, true))
    return () => root.replaceChildren()
  }, [equation, hand])
  useHandwriting(host, hand, font, equation, fontsVersion)
  return <span ref={host} className="xee-equation" style={{
    width: equation.width + "em", height: equation.height + "em", verticalAlign: -equation.depth + "em",
  }} />
})
