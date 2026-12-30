import { sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { Point } from "./model"

export function screen(point: Point, state: AppState) {
  const { x, y } = sceneCoordsToViewportCoords({ sceneX: point.x, sceneY: point.y }, state)
  return { x: x - state.offsetLeft, y: y - state.offsetTop }
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
