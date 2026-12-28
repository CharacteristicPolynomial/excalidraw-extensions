import { FONT_FAMILY, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import type { Elements } from "../core/extensions"
import { diagnose, parseMath, type Problem, type Run } from "./parse"
import { equation, validate } from "./formula"
import { ErrorTip } from "./ErrorTip"
import { Grid, SceneSlice, useComposition } from "./composite"

type Equation = ReturnType<typeof equation>
type Layout = { parts: (string | Equation | Problem)[]; render: boolean; invalid: boolean }
type LayerItem = {
  element: ExcalidrawTextElement
  layout: Layout
  index: number
  x: number
  y: number
  zoom: number
}

const families = new Map(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]))

// A check does not trigger a request for missing native font subsets.
function availableFamily(font: string, text: string) {
  return [font, "Xiaolai"].filter(name => text && document.fonts?.check('20px "' + name + '"', text))
    .map(name => '"' + name + '"').concat("system-ui", "sans-serif").join(", ")
}

function layoutText(runs: Run[], hand: boolean, editing: boolean): Layout {
  let render = false, invalid = false
  const parts = runs.map(run => {
    if (run.kind === "text") return run.value
    if (run.kind === "error") {
      invalid = true
      return diagnose(run)
    }
    try {
      const display = runs.length === 1 || run.display
      if (editing) {
        validate(run.value, display)
        return run.source
      }
      const result = equation(run.value, display, hand)
      render = true
      return result
    } catch (err) {
      invalid = true
      return diagnose(run, err)
    }
  })
  return { parts, render, invalid }
}

// Keep source, styles, editing and history native. Only fit the selection
// rectangle after layout. Read-only scenes never receive geometry updates.
export function MathLayer({ api, readOnly }: { api: ExcalidrawImperativeAPI; readOnly: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<LayerItem[]>([])
  const [fontsVersion, setFontsVersion] = useState(0)
  useLayoutEffect(() => {
    let previous = ""
    let revisions: { id: string; version: number; nonce: number; deleted: boolean }[] = []
    const sources = new Map<string, { text: string; hand: boolean; editing: boolean; layout: Layout | null }>()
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
        if (state.isLoading) continue
        const editing = state.editingTextElement?.id === element.id
        const point = sceneCoordsToViewportCoords({ sceneX: element.x, sceneY: element.y }, state)
        const x = point.x - state.offsetLeft
        const y = point.y - state.offsetTop
        const zoom = state.zoom.value
        const reach = (element.width + element.height) * zoom
        if (x + reach < 0 || y + reach < 0 || x - reach > state.width || y - reach > state.height) continue
        const hand = element.fontFamily === FONT_FAMILY.Excalifont || element.fontFamily === FONT_FAMILY.Virgil
        let source = sources.get(element.id)
        if (source?.text !== text || source.hand !== hand || source.editing !== editing) {
          const runs = parseMath(text)
          source = { text, hand, editing, layout: runs && runs.length <= 64 ? layoutText(runs, hand, editing) : null }
          sources.set(element.id, source)
        }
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
        <MathText key={item.element.id} {...item} fontsVersion={fontsVersion} tips={tips} />)}
    </div>
    {hasError && <>
      {items.map(item => !item.layout.render && !item.element.locked &&
        <MathText key={item.element.id} {...item} fontsVersion={fontsVersion} tips />)}
      <ErrorTip theme={state.theme} editing={state.editingTextElement?.id} />
    </>}
  </div>
}

function MathText({ element, layout, x, y, zoom, index, fontsVersion, tips }: LayerItem & {
  fontsVersion: number; tips: boolean
}) {
  const font = families.get(element.fontFamily) ?? "Excalifont"
  const family = useMemo(() => availableFamily(font, element.text), [font, element.text, fontsVersion])
  const { width, height, angle, fontSize, textAlign, opacity, strokeColor, lineHeight } = element
  return <div aria-hidden="true" className={layout.render ? "xee-math" : "xee-source-mirror"} data-source={element.text} data-text-id={element.id} style={{
    left: x + width * (zoom - 1) / 2, top: y + height * (zoom - 1) / 2,
    width, height, fontSize, fontFamily: family, lineHeight, zIndex: layout.render ? index : 2, "--xee-text-font": family,
    justifyContent: textAlign === "center" ? "center" : textAlign === "right" ? "flex-end" : "flex-start",
    transform: "scale(" + zoom + ") rotate(" + angle + "rad)",
  } as CSSProperties}>
    <div style={{
      textAlign: textAlign === "right" || textAlign === "center" ? textAlign : "left",
      color: layout.render ? strokeColor : "transparent", opacity: opacity / 100,
      width: element.autoResize ? "max-content" : "100%",
      whiteSpace: element.autoResize ? "pre" : "pre-wrap",
    }}>
      {layout.parts.map((part, i) => {
        if (typeof part === "string") return part
        if (!("message" in part)) return <Glyphs key={i} equation={part} />
        if (!tips || element.locked) return part.source
        const { source, start, end, message } = part
        return <span key={i}>{source.slice(0, start)}<span className="xee-invalid" data-xee-error={message}>
          {source.slice(start, end)}
        </span>{source.slice(end)}</span>
      })}
    </div>
  </div>
}

export const Glyphs = memo(function Glyphs({ equation }: { equation: Equation }) {
  const host = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const root = host.current!
    if ("node" in equation) {
      root.replaceChildren(equation.node)
    } else {
      const svg = new DOMParser().parseFromString(equation.svg, "image/svg+xml").documentElement
      if (svg.localName !== "svg") return
      root.replaceChildren(document.importNode(svg, true))
    }
    return () => root.replaceChildren()
  }, [equation])
  return <span ref={host} className="xee-equation" style={"width" in equation ? {
    width: equation.width + "em", height: equation.height + "em", verticalAlign: -equation.depth + "em",
  } : undefined} />
})
