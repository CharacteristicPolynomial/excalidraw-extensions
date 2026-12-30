import type { Messages } from "../i18n/locales/en"
import { CaptureUpdateAction } from "@excalidraw/excalidraw"
import { createRef } from "react"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { Elements, Extension } from "./extensions"
import { connectPicking, selectGroup, selectionBlocked } from "./picking"
import { createRadarSource } from "../radar/source"
import { createPlacement } from "./placement"
import { createMarkdown } from "../markdown/controller"
import { createAnnotations } from "../annotations/controller"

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
}
const idle: Snapshot = { active: null, view: "" }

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
  const focusToolbar = () => toolbar.current?.focus({ preventScroll: true })
  const source = createRadarSource(api, focusToolbar)
  const annotations = createAnnotations(api, focusToolbar)
  const markdown = createMarkdown(api, focusToolbar)
  const placement = createPlacement(api, ({ groupId, members }, m) => {
    const state = api.getAppState()
    if (!connected || insertionBlocker(state, m)) return
    focusToolbar()
    api.setActiveTool({ type: "selection" })
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...members],
      appState: selectGroup(members, groupId),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    })
  })
  function publish(next: Snapshot) {
    snapshot = next
    listeners.forEach(listener => listener())
  }
  function sync(elements: Elements, state: AppState) {
    annotations.sync(elements, state)
    markdown.sync(state)
    placement.sync(state)
    source.sync(state)
    // Render the intact group during a native move, but leave editing blocked until pointerup.
    const active = selection(elements, state, registry, snapshot.active?.styles, { followMove: true })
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
      publish({ active, view })
    }
  }
  function openSource() {
    if (snapshot.active && !selectionBlocked(api.getAppState())) source.open(snapshot.active.group.groupId)
  }
  return {
    api, registry, openSource, source, toolbar, annotations, markdown, placement,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    read: () => snapshot,
    connect() {
      connected = true
      const unsubscribe = api.onChange(sync)
      const disconnectAnnotations = annotations.connect()
      const disconnectMarkdown = markdown.connect()
      const disconnectPlacement = placement.connect()
      const disconnectSource = source.connect()
      const disconnectPicking = connectPicking(api, registry, () =>
        snapshot.active?.extension.pick ? snapshot.active.group : null, openSource)
      sync(api.getSceneElements(), api.getAppState())
      return () => {
        connected = false
        disconnectPicking()
        unsubscribe()
        disconnectSource()
        disconnectPlacement()
        disconnectAnnotations()
        disconnectMarkdown()
        snapshot = idle
      }
    },
    insert(extension: Extension | "annotate" | "markdown", m: Messages) {
      if (!connected) return
      const state = api.getAppState()
      const message = insertionBlocker(state, m)
      if (message) {
        api.setToast({ message })
        return
      }
      if (extension === "annotate") return annotations.start()
      if (extension === "markdown") return markdown.start()
      focusToolbar()
      placement.begin(extension, m)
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
