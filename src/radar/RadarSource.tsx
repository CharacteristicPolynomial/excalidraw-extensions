import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { SourceCaption } from "../core/SourceCaption"
import type { createRadarSource } from "./source"
import { useMessages, format } from "../i18n"
import { MAX_DIMENSIONS, parseDimensions } from "./model"
import { clamp, screen } from "./position"

type Controller = ReturnType<typeof createRadarSource>
type View = NonNullable<ReturnType<Controller["read"]>>

export function RadarSource({ controller }: { controller: Controller }) {
  const view = useSyncExternalStore(controller.subscribe, controller.read, controller.read)
  if (!view) return null
  return <div className="xee-host">
    <div className="xee-layer" data-theme={view.state.theme}>
      <Editor key={view.edit.original.id} controller={controller} {...view} />
    </div>
  </div>
}

function Editor({ state, edit, controller }: View & { controller: Controller }) {
  const chart = edit.model
  const m = useMessages()
  const input = useRef<HTMLTextAreaElement>(null)
  const canvasClick = useRef(false)
  const done = useRef(false)
  const [text, setText] = useState(edit.initial)
  const parsed = parseDimensions(text)
  const error = "error" in parsed ? parsed : null
  const showError = !!error && !!text.trim()
  const errorId = useId()
  const [scroll, setScroll] = useState(0)
  const center = screen(chart.center, state)
  const fontSize = clamp(Math.round(20 * state.zoom.value), 14, 32)
  const line = Math.round(fontSize * 1.4)
  const inset = 10
  const width = Math.min(Math.round(Math.max(8, ...chart.config.dims.map(d => Math.min(20, d.name.length + 5))) * fontSize), state.width - inset - 10)
  const topLimit = state.height > 480 ? 100 : 32
  const bottom = state.height - (state.height > 480 ? 64 : 8)
  const rows = clamp(text.split("\n").length, chart.config.dims.length, MAX_DIMENSIONS)
  const height = Math.min(line * rows + 20, Math.max(44, bottom - topLimit))
  const left = Math.round(clamp(center.x - width / 2, inset, state.width - width - 10))
  const top = Math.round(clamp(center.y - height / 2, topLimit, bottom - height))
  const side = state.width - left - width >= 195 ? "right" : left - inset >= 195 ? "left" : "above"
  const errorTop = side === "above" ? -8 :
    clamp(10 + ((error?.line ?? 1) - .5) * line - scroll, 16, height - 16)

  useLayoutEffect(() => {
    const field = input.current!
    field.focus({ preventScroll: true })
    field.select()
    // Some host toolbar buttons prevent focus changes on pointer-down.
    // Commit before a save or export action reads the native scene.
    function outside(e: PointerEvent) {
      if (e.target === field || field.ownerDocument.activeElement !== field) return
      // A canvas click will select its own target. Avoid adding a separate
      // history entry for deselecting the just-committed chart.
      canvasClick.current = e.target instanceof HTMLCanvasElement
      field.blur()
    }
    const doc = field.ownerDocument
    doc.addEventListener("pointerdown", outside, true)
    function wheel(e: WheelEvent) {
      if (e.ctrlKey) e.preventDefault()
    }
    field.addEventListener("wheel", wheel, { passive: false })
    return () => {
      field.removeEventListener("wheel", wheel)
      doc.removeEventListener("pointerdown", outside, true)
    }
  }, [])

  function exit(cancel = false) {
    if (done.current) return
    done.current = true
    controller.finish(!cancel && "dims" in parsed ? parsed.dims : undefined, { deselect: canvasClick.current })
  }
  return <div className="xee-radar-source" style={{ left, top, width, height }}
    onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}
    onKeyUp={e => e.stopPropagation()} onCut={e => e.stopPropagation()}
    onCopy={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}>
    <SourceCaption tool="radar" />
    <textarea ref={input} aria-label={m.batch} aria-invalid={showError}
      aria-describedby={showError ? errorId : undefined} autoComplete="off" spellCheck={false}
      wrap="off" value={text} placeholder={"A 90\nB 80\nC 70"}
      style={{ fontSize, lineHeight: line + "px" }}
      onScroll={e => setScroll(e.currentTarget.scrollTop)}
      onChange={e => {
        setText(e.currentTarget.value)
        controller.input(e.currentTarget.value)
      }} onBlur={() => exit()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault()
          if (e.key === "Escape" || !error) exit(e.key === "Escape")
        }
      }} />
    {showError && <div id={errorId} className="xee-error" role="alert" data-side={side} style={{ top: errorTop }}>
      {error.line && <strong>{format(m.line, error.line)}</strong>}{format(m[error.error], MAX_DIMENSIONS)}
    </div>}
  </div>
}
