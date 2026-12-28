import { getCommonBounds, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { Elements } from "../core/extensions"
import type { Point } from "./model"

export function screen(point: Point, state: AppState) {
  const { x, y } = sceneCoordsToViewportCoords({ sceneX: point.x, sceneY: point.y }, state)
  return { x: x - state.offsetLeft, y: y - state.offsetTop }
}

export function bounds(elements: Elements, state: AppState) {
  const [x, y, x2, y2] = getCommonBounds(elements)
  const start = screen({ x, y }, state)
  const end = screen({ x: x2, y: y2 }, state)
  return { left: start.x, top: start.y, right: end.x, bottom: end.y }
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function panelPosition(rect: ReturnType<typeof bounds>, state: AppState, height: number) {
  const { width, height: h } = state
  const inset = width > 720 && !state.zenModeEnabled ? 232 : 12
  const end = width - (width <= 720 ? 44 : 16)
  // Allow 6px for the selection outline and 18px to the panel.
  const gap = 24
  const rightSpace = end - rect.right - gap
  const leftSpace = rect.left - inset - gap
  const minWidth = 228
  const right = rightSpace >= minWidth || rightSpace >= leftSpace
  const available = right ? rightSpace : leftSpace
  const w = Math.min(end - inset, clamp(available, minWidth, 246))
  const x = right ? rect.right + gap : rect.left - gap - w
  const top = width > 900 ? 74 : 118
  const bottom = h - (width <= 720 && h > 690 ? 138 : 70)
  return {
    left: Math.round(clamp(x, inset, end - w)), width: Math.max(0, Math.floor(w)),
    top: Math.round(clamp(rect.top - 6, top, bottom - height)),
  }
}
