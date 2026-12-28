import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw"
import { createRef } from "react"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { Elements, Extension } from "./extensions"

function selection(elements: Elements, state: AppState, registry: readonly Extension[]) {
  if (state.viewModeEnabled || state.activeTool.type !== "selection" ||
      state.editingGroupId || state.editingTextElement || state.editingLinearElement ||
      state.isRotating || state.isResizing || state.selectedElementsAreBeingDragged ||
      state.openDialog || state.selectionElement) return null
  const ids = Object.keys(state.selectedElementIds).filter(id => state.selectedElementIds[id])
  if (!ids.length) return null
  const first = elements.find(e => !e.isDeleted && state.selectedElementIds[e.id])
  if (!first || first.groupIds.length !== 1) return null
  const [id] = first.groupIds
  for (const extension of registry) {
    const group = extension.match(elements, id)
    if (!group) continue
    if (ids.length !== group.members.length ||
        group.members.some(e => e.locked || !state.selectedElementIds[e.id])) return null
    // Freeze the revision, not a reference to a possibly mutated engine object.
    const revision = JSON.stringify([id, group.members.map(e => [e.id, e.version, e.versionNonce])])
    return { extension, group, revision }
  }
  return null
}

type Snapshot = {
  active: ReturnType<typeof selection>
  view: string
  panel: boolean
}
const idle: Snapshot = { active: null, view: "", panel: false }

function newGroupId() {
  // Unlike randomUUID(), getRandomValues() also works on plain HTTP origins.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}

function insertionBlocker(state: AppState) {
  if (state.viewModeEnabled) return "当前画布只读"
  if (state.editingGroupId) return "请先退出组内编辑，再插入图形"
  if (state.editingTextElement || state.editingLinearElement || state.openDialog) {
    return "请先结束当前编辑，再插入图形"
  }
  if (state.isLoading || state.width <= 0 || state.height <= 0) return "画布正在加载，请稍后再试"
  return null
}

function selectGroup(elements: Elements, id: string) {
  return {
    selectedGroupIds: { [id]: true },
    selectedElementIds: Object.fromEntries(elements
      .filter(e => !e.isDeleted && e.groupIds.includes(id)).map(e => [e.id, true as const])),
  }
}

// The host toolbar and sibling overlay share one subscription, independent of
// how frequently the host chooses to render either React subtree.
export function createSession(api: ExcalidrawImperativeAPI, registry: readonly Extension[]) {
  let snapshot = idle
  const listeners = new Set<() => void>()
  let connected = false
  const toolbar = createRef<HTMLDivElement>()
  const focusToolbar = () => toolbar.current?.focus({ preventScroll: true })
  function publish(next: Snapshot) {
    snapshot = next
    listeners.forEach(listener => listener())
  }
  function sync(elements: Elements, state: AppState) {
    const active = selection(elements, state, registry)
    if (!active) {
      if (snapshot !== idle) publish(idle)
      return
    }
    const view = [state.scrollX, state.scrollY, state.zoom.value, state.offsetLeft, state.offsetTop,
      state.width, state.height, state.theme, state.viewBackgroundColor].join("/")
    const same = active.revision === snapshot.active?.revision
    if (!same || view !== snapshot.view) publish({ active, view, panel: same && snapshot.panel })
  }
  function setPanel(panel: boolean) {
    if (!panel) focusToolbar()
    if (snapshot.active && panel !== snapshot.panel) publish({ ...snapshot, panel })
  }
  return {
    api, registry, setPanel, toolbar,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    read: () => snapshot,
    connect() {
      connected = true
      const unsubscribe = api.onChange(sync)
      sync(api.getSceneElements(), api.getAppState())
      return () => {
        connected = false
        unsubscribe()
        snapshot = idle
      }
    },
    insert(extension: Extension) {
      if (!connected) return
      const state = api.getAppState()
      const message = insertionBlocker(state)
      if (message) {
        api.setToast({ message })
        return
      }
      const center = viewportCoordsToSceneCoords({
        clientX: state.offsetLeft + state.width / 2,
        clientY: state.offsetTop + state.height / 2,
      }, state)
      const groupId = newGroupId()
      const added = extension.create(center, state, groupId)
      focusToolbar()
      if (state.activeTool.type !== "selection") api.setActiveTool({ type: "selection" })
      api.updateScene({
        elements: [...api.getSceneElementsIncludingDeleted(), ...added],
        appState: selectGroup(added, groupId),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      })
    },
    commit(revision: string, change: (scene: Elements) => Elements) {
      if (!connected || revision !== snapshot.active?.revision) return
      const scene = api.getSceneElementsIncludingDeleted()
      const current = selection(scene, api.getAppState(), registry)
      if (!current || current.revision !== revision) return
      const elements = change(scene)
      api.updateScene({
        elements,
        appState: selectGroup(elements, current.group.groupId),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      })
    },
  }
}
export type Session = ReturnType<typeof createSession>
