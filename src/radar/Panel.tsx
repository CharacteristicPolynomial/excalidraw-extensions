import { useMessages, format } from "../i18n"
import { useId, useLayoutEffect, useRef, useState } from "react"
import { formatDimensions, MAX_DIMENSIONS, parseDimensions, type RadarConfig } from "./model"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { Radar } from "./elements"
import type { EditContext } from "../core/extensions"
import { clamp, screen } from "./position"
import { usePanelPosition } from "./usePanelPosition"

type Props = {
  state: AppState
  chart: Radar
  anchor: EditContext["panelAnchor"]
  draft: RadarConfig
  change(value: RadarConfig): void
  revision: string
  preview(value: RadarConfig | null): void
  insert(): void
  close(): void
}

export function Panel({ state, chart, anchor, draft, change, revision, preview, insert, close }: Props) {
  const m = useMessages()
  const { form, style, surface, grip } = usePanelPosition(chart, state, anchor)
  const input = useRef<HTMLTextAreaElement>(null)
  const [edit, setEdit] = useState<{ text: string; parsed: ReturnType<typeof parseDimensions> } | null>(null)
  const cancel = useRef(false)
  const error = edit?.text.trim() && "error" in edit.parsed ? edit.parsed : null
  const valuesId = useId()
  const errorId = useId()
  const bubble = useRef<HTMLDivElement>(null)
  const leftSpace = style.left
  const rightSpace = state.width - style.left - style.width
  // Point away from the chart when the outer margin is wide enough.
  const outside = style.left + style.width / 2 > screen(chart.center, state).x ? "right" : "left"
  const side = Math.min(leftSpace, rightSpace) >= 194 ? outside :
    Math.max(leftSpace, rightSpace) < 194 ? "above" : leftSpace > rightSpace ? "left" : "right"
  useLayoutEffect(() => {
    const tip = bubble.current
    const field = input.current
    const panel = form.current
    if (!tip || !field || !panel || !error) return
    // The bubble is outside the scrolling area, anchored to the offending row.
    const sync = () => {
      const css = getComputedStyle(field)
      const line = parseFloat(css.lineHeight)
      const start = field.getBoundingClientRect().top - panel.getBoundingClientRect().top
      const row = parseFloat(css.paddingTop) + ((error.line ?? 1) - 0.5) * line - field.scrollTop
      const y = side === "above" ? start - 8 : start + clamp(row, line / 2, field.clientHeight - line / 2)
      tip.style.top = clamp(y, tip.offsetHeight + 6, panel.clientHeight - tip.offsetHeight / 2 - 4) + "px"
    }
    sync()
    panel.addEventListener("scroll", sync, true)
    return () => panel.removeEventListener("scroll", sync, true)
  }, [error, form, side, style.height, style.width, m])
  useLayoutEffect(() => { setEdit(null) }, [revision])
  useLayoutEffect(() => {
    // A host toolbar may prevent the normal focus change on mouse down.
    // Finish the field before a save/export handler reads the native scene.
    function blurOutside(e: Event) {
      if (e.target instanceof Element && e.target.closest(".xee-completion")) return
      const field = input.current
      if (field && field !== e.target && document.activeElement === field) field.blur()
    }
    document.addEventListener("pointerdown", blurOutside, true)
    return () => document.removeEventListener("pointerdown", blurOutside, true)
  }, [])
  const patch = (value: Partial<RadarConfig>) => change({ ...chart.config, ...value })
  function finish() {
    if (!edit) return
    if (error && !cancel.current) return
    setEdit(null)
    if (!cancel.current && "dims" in edit.parsed) patch({ dims: edit.parsed.dims })
    else preview(null)
  }
  return <form ref={form} className="xee-panel" style={style}
    aria-label={m.editRadar}
    {...surface} onWheel={e => e.stopPropagation()}
    onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}
    onCut={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}
    onSubmit={e => e.preventDefault()}>
    <div className="xee-fields">
      <div className="xee-options">
        <button type="button" className="xee-close" aria-label={m.close} onClick={close}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 4 8 8M4 12l8-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <div className="xee-row">
          <button type="button" className="xee-grip" aria-label={m.move} {...grip}>
            {m.levels}
          </button>
          <select aria-label={m.levels} value={draft.levels} onChange={e => patch({ levels: Number(e.target.value) })}>
            {Array.from({ length: 8 }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </div>
        <div className="xee-row">
          <label htmlFor={valuesId}>{m.show}</label>
          <input id={valuesId} type="checkbox" checked={draft.showValues}
            onChange={e => patch({ showValues: e.target.checked })} />
        </div>
      </div>
      <div className="xee-add-row">
        <button type="button" className="xee-add" onClick={insert} disabled={draft.dims.length >= MAX_DIMENSIONS}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8h10M8 3v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          {m.add}
        </button>
      </div>
      <div className="xee-batch">
        <textarea ref={input} data-xee-complete="batch" aria-label={m.batch} aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined} rows={MAX_DIMENSIONS}
          autoComplete="off" spellCheck={false} wrap="off" value={edit?.text ?? formatDimensions(draft.dims)}
          placeholder={"A 90\nB 80\nC 70"}
          onChange={e => {
            const text = e.currentTarget.value
            const parsed = parseDimensions(text)
            setEdit({ text, parsed })
            preview("dims" in parsed ? { ...chart.config, dims: parsed.dims } : null)
          }}
          onBlur={finish}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
              e.preventDefault()
              if (error && e.key === "Enter") return
              cancel.current = e.key === "Escape"
              e.currentTarget.blur()
              cancel.current = false
            }
          }} />
      </div>
    </div>
    {error && <div ref={bubble} id={errorId} className="xee-error" data-side={side} role="alert">
      {error.line && <strong>{format(m.line, error.line)}</strong>}{format(m[error.error], MAX_DIMENSIONS)}
    </div>}
  </form>
}
