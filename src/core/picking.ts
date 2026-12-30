import { CaptureUpdateAction } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI, PointerDownState } from "@excalidraw/excalidraw/types"
import type { Elements, Extension, Group } from "./extensions"

export function selectionBlocked(state: AppState, followMove = false) {
  return !!(state.viewModeEnabled || state.activeTool.type !== "selection" ||
    state.editingGroupId || state.editingTextElement || state.editingLinearElement ||
    state.isRotating || state.isResizing || (!followMove && state.selectedElementsAreBeingDragged) ||
    state.openDialog || (state.selectionElement && (state.selectionElement.width || state.selectionElement.height)))
}

export function selectGroup(elements: Elements, id: string) {
  return {
    selectedGroupIds: { [id]: true },
    selectedElementIds: Object.fromEntries(elements
      .filter(e => !e.isDeleted && e.groupIds.includes(id)).map(e => [e.id, true as const])),
  }
}

export function connectPicking(api: ExcalidrawImperativeAPI, registry: readonly Extension[],
  activeGroup: () => Group | null, openSource: () => void) {
  let connected = true
  let start: PointerDownState | null = null
  let tap: (Pick<PointerEvent, "target" | "clientX" | "clientY"> & { groupId: string; text: boolean }) | null = null

  const offDown = api.onPointerDown((tool, down, event) => {
    start = null
    tap = null
    if (tool.type !== "selection" || !event.isPrimary || event.button !== 0 ||
        event.shiftKey || event.altKey || down.withCmdOrCtrl) return
    const state = api.getAppState()
    if (selectionBlocked(state) || (!activeGroup() && Object.keys(state.selectedElementIds).length > 1)) return
    start = down
  })
  const offUp = api.onPointerUp((tool, down, event) => {
    const click = start === down
    start = null
    if (!click || tool.type !== "selection" || event.type !== "pointerup" || event.button !== 0 ||
        event.shiftKey || event.altKey || event.ctrlKey || event.metaKey ||
        down.resize.handleType || down.drag.hasOccurred || down.boxSelection.hasOccurred ||
        down.hit.wasAddedToSelection) return

    const { target, clientX, clientY } = event
    const { hit, origin } = down
    // Native selection may be cleared *after* onPointerUp for clicks inside
    // the common bounding box. Let the native tool finish before filling a miss.
    queueMicrotask(() => {
      if (!connected) return
      const state = api.getAppState()
      if (selectionBlocked(state) || state.contextMenu) return
      const active = activeGroup()
      if (active && active.members.some(e => e.id === hit.element?.id)) {
        tap = { target, clientX, clientY, groupId: active.groupId, text: hit.element?.type === "text" }
        return
      }
      if (!active && Object.keys(state.selectedElementIds).length) return
      if (hit.element && !hit.hasHitCommonBoundingBoxOfSelectedElements) return
      const elements = api.getSceneElements()
      for (const extension of registry) {
        const group = extension.pick?.(elements, origin)
        if (!group) continue
        tap = { target, clientX, clientY, groupId: group.groupId, text: false }
        if (active) return
        api.updateScene({
          appState: selectGroup(group.members, group.groupId),
          captureUpdate: CaptureUpdateAction.NEVER,
        })
        break
      }
    })
  })

  // A fast second click can open an inline input and still dispatch dblclick
  // to the original canvas. Keep the group intact for that exact click only.
  // Modified clicks, native group editing and input text selection pass through.
  function doubleClick(event: MouseEvent) {
    const last = tap
    tap = null
    if (!last || activeGroup()?.groupId !== last.groupId || event.target !== last.target || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        Math.abs(event.clientX - last.clientX) > 1 || Math.abs(event.clientY - last.clientY) > 1) return
    event.preventDefault()
    event.stopPropagation()
    if (!last.text) openSource()
  }
  window.addEventListener("dblclick", doubleClick, true)
  return () => {
    connected = false
    offDown()
    offUp()
    window.removeEventListener("dblclick", doubleClick, true)
  }
}
