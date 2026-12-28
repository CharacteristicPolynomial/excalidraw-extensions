import type { Messages } from "../i18n/locales/en"
import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw"
import { createRef } from "react"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { EditContext, Elements, Extension } from "./extensions"
import { connectPicking, selectGroup, selectionBlocked } from "./picking"

type NativeStyles = { groupId: string; fonts: Map<string, string>; corners: Map<string, boolean> }

function selection(elements: Elements, state: AppState, registry: readonly Extension[],
  previous: NativeStyles | undefined, { reflow = false, cornersChanged = false, followMove = false }) {
  if (selectionBlocked(state, followMove)) return null
  const ids = Object.keys(state.selectedElementIds).filter(id => state.selectedElementIds[id])
  if (!ids.length) return null
  const first = elements.find(e => !e.isDeleted && state.selectedElementIds[e.id])
  if (!first || first.groupIds.length !== 1) return null
  const [id] = first.groupIds
  // Undoing a native font change can leave the prior layout's coordinates
  // until the editor repositions the text. Only allow this for the same group.
  const fonts = new Map<string, string>()
  const corners = new Map<string, boolean>()
  for (const e of elements) {
    if (e.isDeleted || !state.selectedElementIds[e.id]) continue
    if (e.type === "line") {
      corners.set(e.id, !!e.roundness)
      if (previous?.groupId === id && previous.corners.has(e.id) &&
          previous.corners.get(e.id) !== !!e.roundness) cornersChanged = true
    }
    if (e.type !== "text") continue
    const font = [e.fontFamily, e.fontSize, e.textAlign].join("/")
    fonts.set(e.id, font)
    if (previous?.groupId === id && previous.fonts.has(e.id) && previous.fonts.get(e.id) !== font) reflow = true
  }
  for (const extension of registry) {
    const group = extension.match(elements, id, reflow, cornersChanged)
    if (!group) continue
    if (ids.length !== group.members.length ||
        group.members.some(e => e.locked || !state.selectedElementIds[e.id])) return null
    // Freeze the revision, not a reference to a possibly mutated engine object.
    const revision = JSON.stringify([id, group.members.map(e => [e.id, e.version, e.versionNonce])])
    return { extension, group, revision, cornersChanged, styles: { groupId: id, fonts, corners } }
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

function insertionBlocker(state: AppState, m: Messages) {
  if (state.viewModeEnabled) return m.readOnly
  if (state.editingGroupId) return m.exitGroup
  if (state.editingTextElement || state.editingLinearElement || state.openDialog) {
    return m.exitEdit
  }
  if (state.isLoading || state.width <= 0 || state.height <= 0) return m.loading
  return null
}

// The host toolbar and sibling overlay share one subscription, independent of
// how frequently the host chooses to render either React subtree.
export function createSession(api: ExcalidrawImperativeAPI, registry: readonly Extension[]) {
  let snapshot = idle
  const listeners = new Set<() => void>()
  let connected = false
  const toolbar = createRef<HTMLDivElement>()
  const panelAnchor: EditContext["panelAnchor"] = { current: null }
  const focusToolbar = () => toolbar.current?.focus({ preventScroll: true })
  function publish(next: Snapshot) {
    snapshot = next
    listeners.forEach(listener => listener())
  }
  function sync(elements: Elements, state: AppState) {
    // Render the intact group during a native move, but leave editing blocked until pointerup.
    const active = selection(elements, state, registry, snapshot.active?.styles, { followMove: true })
    const pinned = panelAnchor.current
    if (pinned && (active ? active.group.groupId !== pinned.groupId :
        !state.selectedGroupIds[pinned.groupId] || Object.keys(state.selectedGroupIds).length > 1)) {
      panelAnchor.current = null
    }
    if (!active) {
      const view = [state.height, state.theme, state.openDialog?.name, state.openSidebar?.name,
        state.zenModeEnabled, state.viewModeEnabled].join("/")
      if (snapshot.active || view !== snapshot.view) publish({ ...idle, view })
      return
    }
    const view = [state.scrollX, state.scrollY, state.zoom.value, state.offsetLeft, state.offsetTop,
      state.width, state.height, state.theme, state.viewBackgroundColor, state.openSidebar?.name,
      !!state.contextMenu, state.selectedElementsAreBeingDragged, state.zenModeEnabled, state.openDialog?.name].join("/")
    if (active.revision !== snapshot.active?.revision || view !== snapshot.view) {
      const panel = active.group.groupId !== snapshot.active?.group.groupId || snapshot.panel
      publish({ active, view, panel })
    }
  }
  function openPanel() {
    if (!snapshot.active || snapshot.panel || api.getAppState().openSidebar) return
    publish({ ...snapshot, panel: true })
  }
  function closePanel() {
    if (!snapshot.active || !snapshot.panel) return
    focusToolbar()
    publish({ ...snapshot, panel: false })
  }
  return {
    api, registry, openPanel, closePanel, toolbar, panelAnchor,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    read: () => snapshot,
    connect() {
      connected = true
      const unsubscribe = api.onChange(sync)
      const disconnectPicking = connectPicking(api, registry, () =>
        snapshot.active?.extension.pick ? snapshot.active.group : null, openPanel)
      sync(api.getSceneElements(), api.getAppState())
      return () => {
        connected = false
        disconnectPicking()
        unsubscribe()
        panelAnchor.current = null
        snapshot = idle
      }
    },
    insert(extension: Extension, m: Messages) {
      if (!connected) return
      const state = api.getAppState()
      const message = insertionBlocker(state, m)
      if (message) {
        api.setToast({ message })
        return
      }
      const center = viewportCoordsToSceneCoords({
        clientX: state.offsetLeft + state.width / 2,
        clientY: state.offsetTop + state.height / 2,
      }, state)
      const groupId = newGroupId()
      const added = extension.create(center, state, groupId, m)
      focusToolbar()
      if (state.activeTool.type !== "selection") api.setActiveTool({ type: "selection" })
      api.updateScene({
        elements: [...api.getSceneElementsIncludingDeleted(), ...added],
        appState: selectGroup(added, groupId),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      })
    },
    commit(revision: string, change: (scene: Elements) => Elements, derived = false) {
      if (!connected || revision !== snapshot.active?.revision) return
      const scene = api.getSceneElementsIncludingDeleted()
      const current = selection(scene, api.getAppState(), registry, snapshot.active.styles,
        { reflow: derived, cornersChanged: derived && snapshot.active.cornersChanged })
      if (!current || current.revision !== revision) return
      const elements = change(scene)
      if (elements.length === scene.length && elements.every((e, i) => e === scene[i])) return
      // A remove button can unmount on the very next render. Return keyboard
      // focus to the editor before that happens, so native undo still works.
      if (!derived) focusToolbar()
      api.updateScene({
        elements,
        appState: selectGroup(elements, current.group.groupId),
        captureUpdate: derived ? CaptureUpdateAction.NEVER : CaptureUpdateAction.IMMEDIATELY,
      })
    },
  }
}
export type Session = ReturnType<typeof createSession>
