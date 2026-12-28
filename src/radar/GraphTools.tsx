import { useMessages, format } from "../i18n"
import { useLayoutEffect, useState } from "react"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { EditContext } from "../core/extensions"
import { axisEnd } from "./model"
import { clamp, screen } from "./position"
import type { Radar } from "./elements"
import type { Field } from "./InlineField"

export function GraphTools({ api, chart, state, panel, edit, remove }: {
  api: ExcalidrawImperativeAPI
  chart: Radar
  state: AppState
  panel?: EditContext["panelAnchor"]
  edit(field: Field): void
  remove(index: number): void
}) {
  const m = useMessages()
  const count = chart.config.dims.length
  const [hover, setHover] = useState<string | null>(null)
  const ends = chart.config.dims.map((_, i) => screen(axisEnd(chart.center, chart.radius, i, count), state))
  const center = screen(chart.center, state)
  const texts = chart.members.filter(e => e.type === "text")
  const target = texts.find(e => e.id === hover)
  const [active, setActive] = useState<number | null>(null)
  const pairs = ends.map((end, index) => {
    const boxes = texts.filter(t => t.customData?.excalidrawExtensions.index === index).map(t => {
      const { x, y } = screen(t, state)
      return { x, y, right: x + t.width * state.zoom.value, bottom: y + t.height * state.zoom.value }
    })
    const left = Math.min(...boxes.map(b => b.x))
    const right = Math.max(...boxes.map(b => b.right))
    const top = Math.min(...boxes.map(b => b.y))
    const bottom = Math.max(...boxes.map(b => b.bottom))
    const onLeft = end.x < center.x
    let x = onLeft ? left - 20 : right + 20
    let y = (top + bottom) / 2
    // A fixed panel can get closer to the label as the user edits it.
    // Keep the delete button in the remaining gap or just above the text.
    const card = panel?.current
    if (card && y + 12 > card.top && y - 12 < card.top + card.height && x + 16 > card.left && x - 16 < card.left + card.width) {
      x = onLeft ? card.left + card.width + 15 : card.left - 15
      if (onLeft ? x + 12 > left : x - 12 < right) {
        x = clamp(x, left + 12, right - 12)
        y = top - 18
      }
    }
    return { left, right, top, bottom, x: clamp(x, 14, state.width - 14), y: clamp(y, 14, state.height - 14) }
  })
  const pair = active !== null && pairs[active]

  useLayoutEffect(() => {
    // Observe native hits rather than putting pointer targets over the text.
    // A drag on the same label still moves the original group.
    return api.onPointerUp((tool, down, event) => {
      if (tool.type !== "selection" || event.button !== 0 || event.shiftKey || event.altKey ||
          down.withCmdOrCtrl || down.hit.wasAddedToSelection || down.drag.hasOccurred ||
          down.resize.handleType || down.boxSelection.hasOccurred) return
      const hit = down.hit.element
      if (hit?.type !== "text" || !chart.members.some(e => e.id === hit.id)) return
      const { role, index } = hit.customData!.excalidrawExtensions
      edit({ role, index })
    })
  }, [api, chart, edit])

  useLayoutEffect(() => {
    function move(e: PointerEvent) {
      if (e.buttons || e.pointerType === "touch") return
      const x = e.clientX - state.offsetLeft
      const y = e.clientY - state.offsetTop
      const label = texts.find(t => {
        const start = screen(t, state)
        return x >= start.x && x <= start.x + t.width * state.zoom.value &&
          y >= start.y && y <= start.y + t.height * state.zoom.value
      })
      setHover(label?.id ?? null)
      setActive(prev => {
        if (label) return label.customData?.excalidrawExtensions.index
        const last = prev !== null && pairs[prev]
        return last && x >= Math.min(last.x - 15, last.left) && x <= Math.max(last.x + 15, last.right) &&
          y >= Math.min(last.top, last.y - 15) && y <= Math.max(last.bottom, last.y + 15) ? prev : null
      })
    }
    window.addEventListener("pointermove", move, { passive: true })
    return () => window.removeEventListener("pointermove", move)
  }, [state, texts, pairs])

  return <>
    {target && <span className="xee-underline" style={{
      left: screen(target, state).x, top: screen(target, state).y + target.height * state.zoom.value,
      width: target.width * state.zoom.value,
    }} />}
    {count > 3 && active !== null && pair && <button type="button" className="xee-remove-axis"
      aria-label={format(m.removeNamed, chart.config.dims[active].name)}
      style={{ left: pair.x, top: pair.y }} data-testid="radar-remove-axis"
      onPointerDown={e => e.stopPropagation()}
      onClick={() => { setActive(null); setHover(null); remove(active) }}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M3 5h14M7 5V3h6v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6"
          stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>}
  </>
}
