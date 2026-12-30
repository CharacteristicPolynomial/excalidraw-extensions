import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { Messages } from "../i18n/locales/en"
import type { Extension, Group, Size } from "./extensions"

type Point = { x: number; y: number }
type Pointer = { clientX: number; clientY: number; shiftKey: boolean }
type Draft = { tool: Extension; messages: Messages }
type Preview = { title: Extension["title"]; box: Size & { left: number; top: number }; chart: Chart | null; dark: boolean; zoom: number }
type Chart = Group & Size & { center: Point; opacity: number }
type Drag = { id: number; corner: Point; pointer: Pointer; groupId: string; chart: Chart | null }
const customType = (tool: Extension) => "excalidraw-extensions:" + tool.title

// The preview and the finished group use the same scene rectangle. Keep the
// initial corner fixed through direction changes, zoom and Shift transitions.
function rectangle(corner: Point, point: Pointer, state: AppState) {
  const p = viewportCoordsToSceneCoords(point, state)
  const dx = p.x - corner.x
  const dy = p.y - corner.y
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  const width = point.shiftKey ? side : Math.abs(dx)
  const height = point.shiftKey ? side : Math.abs(dy)
  const center = {
    x: corner.x + (dx < 0 ? -width : width) / 2,
    y: corner.y + (dy < 0 ? -height : height) / 2,
  }
  return { center, width, height }
}

export function newGroupId() {
  // getRandomValues() also works on plain HTTP origins.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}

// Draw captures the pointer on its canvas. Only its public down/up events
// start or commit a shape. Hover and keyboard events never write to the scene.
export function createPlacement(api: ExcalidrawImperativeAPI,
  commit: (group: Group, messages: Messages) => void) {
  const listeners = new Set<() => void>()
  let pending: Draft | null = null
  let drag: Drag | null = null
  let preview: Preview | null = null
  let frame: number | undefined
  let retry = false

  function publish(next: Preview | null) {
    if (preview === next) return
    preview = next
    listeners.forEach(fn => fn())
  }
  function matches(state: AppState) {
    const active = state.activeTool
    return pending && !state.viewModeEnabled && !state.isLoading && !state.editingTextElement &&
      active.type === "custom" && active.customType === customType(pending.tool)
  }
  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    retry = false
    pending = drag = null
    publish(null)
  }
  function cancel() {
    const active = matches(api.getAppState())
    reset()
    if (active) api.setActiveTool({ type: "selection" })
  }
  // Keep RoughJS seeds stable during a drag. The engine receives the exact
  // elements from the last preview when the pointer is released in place.
  function chartFor(draft: Draft, gesture: Drag, state: AppState, rect: ReturnType<typeof rectangle>) {
    const { center, width, height } = rect
    // Tiny movements show just the actual dragged box. Never inflate them
    // into a full-sized chart. Fade in the chart as room becomes available.
    const shortSide = Math.min(width, height)
    const opacity = Math.min(1, (shortSide - 16) / 64)
    if (opacity <= 0) return null
    const { groupId, chart } = gesture
    if (chart && chart.width === width && chart.height === height &&
        chart.center.x === center.x && chart.center.y === center.y) return chart
    const created = draft.tool.create(center, state, groupId, draft.messages, { width, height })
    const members = chart ? created.map((element, i) => ({
      ...element, seed: chart.members[i]?.seed ?? element.seed,
    })) : created
    gesture.chart = { ...rect, groupId, members, opacity }
    return gesture.chart
  }
  function previewDrag() {
    frame = undefined
    const state = api.getAppState()
    if (!pending || !drag || !matches(state) || state.openDialog || state.contextMenu) return publish(null)
    const rect = rectangle(drag.corner, drag.pointer, state)
    const center = sceneCoordsToViewportCoords({ sceneX: rect.center.x, sceneY: rect.center.y }, state)
    const zoom = state.zoom.value
    const width = rect.width * zoom
    const height = rect.height * zoom
    if (!width && !height) return publish(null)
    const left = center.x - state.offsetLeft - width / 2
    const top = center.y - state.offsetTop - height / 2
    const dark = state.theme === "dark"
    const box = preview?.box
    if (box && box.left === left && box.top === top && box.width === width &&
        box.height === height && preview?.dark === dark && preview.zoom === zoom) return
    const chart = chartFor(pending, drag, state, rect)
    publish({ title: pending.tool.title, box: { left, top, width, height }, dark, zoom, chart })
  }
  function sync(state: AppState) {
    if (!pending) return
    // Draw leaves a rectangle active after an empty click, but clears
    // unlocked custom tools. Re-arm only for that specific pointer-up.
    if (retry && state.activeTool.type === "selection" && !state.viewModeEnabled &&
        !state.isLoading && !state.editingTextElement && !state.openDialog) {
      retry = false
      activate(pending.tool)
      return
    }
    if (!matches(state)) return reset()
    if (drag && frame === undefined) frame = requestAnimationFrame(previewDrag)
  }

  function activate(tool: Extension) {
    api.setActiveTool({ type: "custom", customType: customType(tool), locked: false })
    api.setCursor("crosshair")
  }

  function connect() {
    let panning = false
    function move(e: PointerEvent) {
      if (!pending || !e.isPrimary || panning || (drag && e.pointerId !== drag.id)) return
      const state = api.getAppState()
      if (drag) {
        drag.pointer = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey }
        sync(state)
      } else if (!(e.target instanceof HTMLCanvasElement) || e.buttons ||
          e.clientX < state.offsetLeft || e.clientX >= state.offsetLeft + state.width ||
          e.clientY < state.offsetTop || e.clientY >= state.offsetTop + state.height) return
      // Draw resets a custom cursor on every move. Leave pan and text alone.
      if (matches(state)) api.setCursor("crosshair")
    }
    function abort(e: PointerEvent) {
      if (drag?.id === e.pointerId) cancel()
    }
    function blur() {
      panning = false
      if (drag) cancel()
    }
    function key(e: KeyboardEvent) {
      if (e.code === "Space" && !drag) panning = e.type === "keydown" && !!pending
      if (!pending || e.isComposing) return
      if (e.type === "keydown" && e.key === "Escape") return cancel()
      if (drag && e.key === "Shift") {
        drag.pointer.shiftKey = e.shiftKey
        sync(api.getAppState())
      }
    }
    const down = api.onPointerDown((tool, _, e) => {
      if (!pending || panning || tool.type !== "custom" || e.button !== 0 || !e.isPrimary) return
      const state = api.getAppState()
      if (!matches(state) || state.openDialog || state.contextMenu) return
      retry = false
      const pointer = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey }
      drag = { id: e.pointerId, pointer, groupId: newGroupId(), chart: null, corner: viewportCoordsToSceneCoords(pointer, state) }
      api.setCursor("crosshair")
    })
    const up = api.onPointerUp((_, __, e) => {
      if (!pending || !drag || e.pointerId !== drag.id) return
      const state = api.getAppState()
      if (e.type !== "pointerup" || e.button !== 0 || !matches(state) || state.openDialog || state.contextMenu) {
        return cancel()
      }
      const chart = chartFor(pending, drag, state, rectangle(drag.corner, e, state))
      if (!chart) {
        retry = true
        drag = null
        publish(null)
        return
      }
      const { messages } = pending
      reset()
      commit(chart, messages)
    })
    window.addEventListener("pointermove", move)
    window.addEventListener("pointercancel", abort, true)
    window.addEventListener("keydown", key, true)
    window.addEventListener("keyup", key, true)
    window.addEventListener("blur", blur)
    return () => {
      down()
      up()
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", abort, true)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("keyup", key, true)
      window.removeEventListener("blur", blur)
      cancel()
    }
  }
  return {
    connect, sync,
    read: () => preview,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    begin(tool: Extension, messages: Messages) {
      reset()
      pending = { tool, messages }
      activate(tool)
    },
  }
}
