import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { EditContext, PanelAnchor } from "../core/extensions"
import type { Radar } from "./elements"
import { bounds, clamp, panelPosition } from "./position"

type Move = {
  id: number
  panel: HTMLFormElement
  start: PanelAnchor
  x: number
  y: number
}

export function usePanelPosition(chart: Radar, state: AppState, anchor: EditContext["panelAnchor"]) {
  const form = useRef<HTMLFormElement>(null)
  const handle = useRef<HTMLButtonElement>(null)
  const move = useRef<Move | null>(null)
  const [pin, setPin] = useState(() => anchor.current)
  const [moving, setMoving] = useState(false)

  // Only movement of the *scene center* invalidates a manual pin. Text and
  // dimension edits can change the bounding box without moving the chart.
  const moved = pin && (Math.abs(pin.center.x - chart.center.x) > 1e-5 ||
    Math.abs(pin.center.y - chart.center.y) > 1e-5)
  useLayoutEffect(() => {
    if (!pin || moved) {
      const height = pin?.height ?? form.current!.offsetHeight
      const { left, top, width } = panelPosition(bounds(chart.members, state), state, height)
      setPin({ groupId: chart.groupId, center: chart.center, left, top, width, height })
    } else if (!moving) anchor.current = pin
  }, [anchor, chart, state, pin, moving, moved])

  function finish(cancel: boolean) {
    const drag = move.current
    if (!drag) return
    move.current = null
    if (cancel) setPin(drag.start)
    setMoving(false)
    if (drag.panel.hasPointerCapture(drag.id)) drag.panel.releasePointerCapture(drag.id)
  }
  useLayoutEffect(() => {
    const cancel = () => finish(true)
    window.addEventListener("blur", cancel)
    return () => {
      window.removeEventListener("blur", cancel)
      const drag = move.current
      if (drag?.panel.hasPointerCapture(drag.id)) drag.panel.releasePointerCapture(drag.id)
      move.current = null
    }
  }, [])

  const initial = pin ?? panelPosition(bounds(chart.members, state), state, 0)
  const right = state.width - (state.width <= 720 ? 44 : 8)
  const width = Math.max(0, Math.min(initial.width, right - 8))
  const left = clamp(initial.left, 8, right - width)
  // Shrink only for a smaller viewport. The native mobile toolbar sits at the bottom.
  const bottom = state.height - (state.width <= 720 ? 70 : 8)
  const inset = state.width <= 720 && bottom >= 240 ? 118 : 8
  const maxHeight = Math.max(0, bottom - inset)
  const height = pin && Math.min(pin.height, maxHeight)
  const top = clamp(initial.top, 8, bottom - (height ?? 0))
  const style = { left, top, width, height: height ?? undefined }

  function place(x: number, y: number) {
    if (!pin) return
    setPin({ ...pin,
      left: Math.round(clamp(x, 8, right - width)),
      top: Math.round(clamp(y, 8, bottom - form.current!.offsetHeight)),
    })
  }
  function drag(event: PointerEvent<HTMLFormElement>) {
    const current = move.current
    if (current?.id !== event.pointerId) return
    place(current.start.left + event.clientX - current.x, current.start.top + event.clientY - current.y)
  }
  const surface = {
    "data-xee-moving": moving || undefined,
    onPointerDown(event: PointerEvent<HTMLFormElement>) {
      event.stopPropagation()
      if (!pin || move.current || event.button !== 0 || !event.isPrimary) return
      const target = event.target
      if (!(target instanceof Element) ||
          target.closest("textarea, select, input, label, button:not(.xee-grip)")) return
      // Leave native scrollbars interactive even when the panel is short.
      if (target instanceof HTMLElement && target.scrollHeight > target.clientHeight &&
          event.clientX - target.getBoundingClientRect().left >= target.clientWidth) return
      event.preventDefault()
      const panel = event.currentTarget
      handle.current?.focus({ preventScroll: true })
      panel.setPointerCapture(event.pointerId)
      move.current = { panel, id: event.pointerId, start: { ...pin, left, top }, x: event.clientX, y: event.clientY }
      setMoving(true)
    },
    onPointerMove: drag,
    onPointerUp(event: PointerEvent<HTMLFormElement>) {
      if (move.current?.id !== event.pointerId) return
      drag(event)
      finish(false)
    },
    onPointerCancel: () => finish(true),
    onLostPointerCapture: () => finish(true),
  }
  const grip = {
    ref: handle,
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key === "Escape") finish(true)
      if (move.current || !event.key.startsWith("Arrow")) return
      event.preventDefault()
      const step = event.shiftKey ? 20 : 4
      const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0
      const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0
      place(left + dx, top + dy)
    },
  }
  return { form, style, surface, grip }
}
