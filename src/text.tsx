import { useMessages, format } from "./i18n"
import { FONT_FAMILY } from "@excalidraw/excalidraw"
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react"
import { diagnose, type Problem } from "./formula/parse"
import { parseInline } from "./formula/inline"
import { equation, validate } from "./formula/formula"

type Equation = ReturnType<typeof equation>
type Layout = {
  parts: { content: string | Equation | Problem; style?: CSSProperties }[]
  render: boolean
  invalid: boolean
}
type Source = { text: string; hand: boolean; editing: boolean; layout: Layout | null }
export type LayerItem = {
  element: ExcalidrawTextElement
  layout: Layout
  index: number
  x: number
  y: number
  zoom: number
}

const families = new Map(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]))

export function prepareText(element: Pick<ExcalidrawTextElement, "text" | "fontFamily"> &
  { originalText?: string }, editing = false, previous?: Source): Source {
  const text = element.originalText || element.text
  const hand = element.fontFamily === FONT_FAMILY.Excalifont || element.fontFamily === FONT_FAMILY.Virgil
  if (previous?.text === text && previous.hand === hand && previous.editing === editing) return previous
  return { text, hand, editing, layout: layoutText(text, hand, editing) }
}

// Group owners position their own text. Give them the displayed dimensions
// before committing the group, without changing its source or adding history.
export function measureRichText(text: string, fontFamily: ExcalidrawTextElement["fontFamily"],
  fontSize: number, lineHeight: number) {
  if (typeof document === "undefined") return
  const { layout } = prepareText({ text, fontFamily })
  if (!layout?.render) return
  const box = document.createElement("div")
  const family = availableFamily(families.get(fontFamily) ?? "Excalifont", text)
  Object.assign(box.style, { position: "fixed", visibility: "hidden", pointerEvents: "none",
    whiteSpace: "pre", width: "max-content", fontFamily: family, fontSize: fontSize + "px", lineHeight })
  box.style.setProperty("--xee-text-font", family)
  for (const { content: part, style } of layout.parts) {
    const parent = style ? document.createElement("span") : box
    if (style) {
      Object.assign(parent.style, style)
      box.append(parent)
    }
    if (typeof part === "string") parent.append(part)
    else if ("message" in part) parent.append(part.source)
    else {
      const span = document.createElement("span")
      span.className = "xee-equation"
      if ("node" in part) span.append(part.node.cloneNode(true))
      else {
        Object.assign(span.style, glyphStyle(part))
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
        svg.style.width = svg.style.height = "100%"
        span.append(svg)
      }
      parent.append(span)
    }
  }
  document.body.append(box)
  const width = box.offsetWidth, height = box.offsetHeight
  box.remove()
  return width && height ? { width, height } : undefined
}

// A check does not trigger a request for missing native font subsets.
function availableFamily(font: string, text: string) {
  return [font, "Xiaolai"].filter(name => text && document.fonts?.check('20px "' + name + '"', text))
    .map(name => '"' + name + '"').concat("system-ui", "sans-serif").join(", ")
}

export function layoutText(text: string, hand: boolean, editing = false): Layout | null {
  const runs = parseInline(text, editing)
  if (!runs || runs.length > 64) return null
  let render = false, invalid = false
  const parts = runs.map(({ style, ...run }) => {
    if (run.kind === "text") {
      if (style) render = true
      return { content: run.value, style }
    }
    if (run.kind === "error") {
      invalid = true
      return { content: diagnose(run) }
    }
    try {
      const display = runs.length === 1 || run.display
      if (editing) {
        validate(run.value, display)
        return { content: run.source }
      }
      const result = equation(run.value, display, hand)
      render = true
      return { content: result, style }
    } catch (err) {
      invalid = true
      return { content: diagnose(run, err) }
    }
  })
  return { parts, render, invalid }
}

export function RenderedText({ element, layout, x, y, zoom, index, fontsVersion, tips }: LayerItem & {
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
      <TextParts layout={layout} tips={tips && !element.locked} />
    </div>
  </div>
}

export function TextParts({ layout, tips = false }: { layout: Layout; tips?: boolean }) {
  const m = useMessages()
  return <>{layout.parts.map(({ content, style }, i) => {
    if (typeof content !== "string" && "message" in content) {
      const { source, start, end, message } = content
      if (!tips) return source
      return <span key={i}>{source.slice(0, start)}<span className="xee-invalid" data-xee-error={format(m[message.key], message.value ?? m.command)}>
        {source.slice(start, end)}
      </span>{source.slice(end)}</span>
    }
    const child = typeof content === "string" ? content : <Glyphs key={i} equation={content} />
    return style ? <span key={i} style={style}>{child}</span> : child
  })}</>
}

function glyphStyle(equation: Equation) {
  return "width" in equation ? {
    width: equation.width + "em", height: equation.height + "em", verticalAlign: -equation.depth + "em",
  } : undefined
}

const Glyphs = memo(function Glyphs({ equation }: { equation: Equation }) {
  const host = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const root = host.current!
    if ("node" in equation) {
      root.replaceChildren(equation.node.cloneNode(true))
    } else {
      const svg = new DOMParser().parseFromString(equation.svg, "image/svg+xml").documentElement
      if (svg.localName !== "svg") return
      root.replaceChildren(document.importNode(svg, true))
    }
    return () => root.replaceChildren()
  }, [equation])
  return <span ref={host} className="xee-equation" style={glyphStyle(equation)} />
})
