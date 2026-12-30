import { CaptureUpdateAction, convertToExcalidrawElements, FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { ExcalidrawElement as Element, ExcalidrawTextElement as Text } from "@excalidraw/excalidraw/element/types"
import { newGroupId } from "../core/placement"
import { selectGroup, selectionBlocked } from "../core/picking"
import { createRadar, recognizeRadar, updateRadar, type Radar } from "./elements"
import { formatDimensions, isRadarConfig, type Point, type RadarConfig } from "./model"

type Model = Pick<Radar, "config" | "center" | "radii">
type Edit = {
  model: Model
  original: Text
  chart?: Radar
  initial: string
  revisions: Map<string, string>
}
type View = { edit: Edit; state: AppState }
const revision = (e: Element) => e.version + "/" + e.versionNonce

function recoverable(e?: Element): e is Text {
  if (e?.type !== "text" || e.isDeleted || e.locked || e.angle || e.groupIds.length ||
      e.containerId || e.boundElements?.length || ![e.x, e.y, e.width, e.height].every(Number.isFinite)) return false
  const tag = e.customData?.excalidrawExtensions
  return tag?.kind === "radar" && tag.schemaVersion === 1 && tag.role === "source" &&
    isRadarConfig(tag.config) && [tag.radii?.x, tag.radii?.y].every(r => Number.isFinite(r) && r > 0 && r <= 1e6)
}

function sourceText(base: Text, model: Model, source: string) {
  const text = source || " "
  const { center, config, radii } = model
  const draft = convertToExcalidrawElements([{
    type: "text", x: 0, y: 0, text, fontFamily: FONT_FAMILY.Excalifont, fontSize: 20,
  }])[0] as Text
  return newElementWith(base, {
    x: center.x - draft.width / 2, y: center.y - draft.height / 2,
    width: draft.width, height: draft.height, text, originalText: text,
    fontFamily: draft.fontFamily, fontSize: draft.fontSize, lineHeight: draft.lineHeight,
    textAlign: "left", verticalAlign: "top", autoResize: true, groupIds: [],
    customData: { ...base.customData, excalidrawExtensions: {
      kind: "radar", schemaVersion: 1, role: "source", config, radii,
    } },
  })
}

// A genuine native text occupies the first label's slot during editing.
// Leave the remaining members as tombstones for collaboration. They keep
// their original IDs and stacking order when the edit closes.
export function createRadarSource(api: ExcalidrawImperativeAPI, focus: () => void) {
  let edit: Edit | null = null
  let view: View | null = null
  const listeners = new Set<() => void>()
  const read = () => api.getSceneElementsIncludingDeleted()
  function show(next: View | null) {
    view = next
    listeners.forEach(fn => fn())
  }
  function begin(original: Text, model: Model, initial: string, chart?: Radar) {
    const draft = chart ? sourceText(original, model, initial) : original
    // Reject unsupported bindings or geometry before hiding any members.
    if (!recoverable(draft)) return
    const ids = new Set((chart?.members ?? [original]).map(e => e.id))
    const revisions = new Map<string, string>()
    const elements = read().map(e => {
      if (!ids.has(e.id)) return e
      const next = e.id === original.id ? draft : newElementWith(e, { isDeleted: true })
      revisions.set(next.id, revision(next))
      return next
    })
    edit = { model, original, chart, initial, revisions }
    api.updateScene({
      elements,
      appState: { selectedElementIds: {}, selectedGroupIds: {}, editingTextElement: draft,
        selectedLinearElement: null, editingLinearElement: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    })
  }
  function open(groupId: string) {
    if (edit || selectionBlocked(api.getAppState())) return
    const chart = recognizeRadar(read(), groupId)
    const label = chart?.members.find(e => {
      const tag = e.customData?.excalidrawExtensions
      return tag?.role === "label" && tag.index === 0
    })
    if (!chart || label?.type !== "text") return
    begin(label, chart, formatDimensions(chart.config.dims), chart)
  }
  function changed(active: Edit, scene: readonly Element[]) {
    let count = 0
    for (const e of scene) {
      const expected = active.revisions.get(e.id)
      if (!expected) continue
      if (expected !== revision(e)) return true
      count++
    }
    return count !== active.revisions.size
  }
  function finish(dims?: RadarConfig["dims"], { interrupted = false, deselect = false } = {}) {
    if (!edit) return
    const active = edit
    const { original, model, chart, revisions } = active
    const scene = read()
    const live = scene.find(e => e.id === original.id)
    const stale = changed(active, scene)
    edit = null
    show(null)
    const clear = { editingTextElement: null, selectedElementIds: {}, selectedGroupIds: {} }
    function releaseEditor() {
      if (api.getAppState().editingTextElement?.id === original.id) {
        api.updateScene({ appState: clear, captureUpdate: CaptureUpdateAction.NEVER })
      }
    }
    if (!recoverable(live) || revisions.get(live.id) !== revision(live)) return releaseEditor()
    if (stale || interrupted || api.getAppState().viewModeEnabled) dims = undefined
    const commit = !!dims && (!chart || formatDimensions(dims) !== formatDimensions(model.config.dims))
    const restoreText = newElementWith({ ...original, index: live.index, version: live.version }, {}, true)
    let elements: Element[] = scene.map(e => {
      if (e.id === live.id) return restoreText
      if (!revisions.has(e.id) || !e.isDeleted) return e
      return newElementWith(e, { isDeleted: false })
    })
    // A host can prune deleted records while the editor is open. If the
    // group is no longer complete, leave the editable native draft intact.
    if (stale && chart && !recognizeRadar(elements, chart.groupId)) return releaseEditor()
    // Excalidraw 0.18.1 excludes in-progress element revisions from history.
    // Restore the pre-edit baseline without recording the draft, then capture
    // just the final change. Both updates use the same fresh scene.
    if (commit) {
      const before = chart ? selectGroup(elements, chart.groupId) : { selectedElementIds: { [original.id]: true as const } }
      api.updateScene({ elements, appState: { ...clear, ...before }, captureUpdate: CaptureUpdateAction.NEVER })
    }
    let groupId = chart?.groupId
    if (chart && commit && dims) {
      elements = updateRadar(elements, chart, { ...model.config, dims })
    } else if (!chart && dims) {
      // An imported draft contains data and geometry, never serialized
      // executable shapes. Allocate fresh IDs even if the draft was copied.
      groupId = newGroupId()
      const restored = createRadar({ ...model.config, dims }, model.center, model.radii, groupId)
      elements = elements.flatMap(e => e.id !== original.id ? [e] : restored.map(part => {
        const tag = part.customData!.excalidrawExtensions
        return tag.role === "label" && tag.index === 0 ?
          newElementWith({ ...part, id: original.id, version: restoreText.version,
            customData: { ...original.customData, ...part.customData } }, {}, true) : part
      }))
    }
    if (!interrupted) focus()
    const selection = groupId ? selectGroup(elements, groupId) : { selectedElementIds: { [original.id]: true as const } }
    api.updateScene({
      elements,
      appState: interrupted || deselect ? clear : { ...clear, ...selection },
      captureUpdate: commit ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
    })
  }
  function input(text: string) {
    const active = edit
    if (!active) return
    const scene = read()
    const live = scene.find(e => e.id === active.original.id)
    if (!recoverable(live) || changed(active, scene)) return finish()
    const draft = sourceText(live, active.model, text)
    active.revisions.set(draft.id, revision(draft))
    api.updateScene({
      elements: scene.map(e => e.id === draft.id ? draft : e),
      appState: { editingTextElement: draft },
      captureUpdate: CaptureUpdateAction.NEVER,
    })
  }
  function sync(state: AppState) {
    const active = edit
    if (!active) return
    if (state.editingTextElement?.id !== active.original.id || state.viewModeEnabled ||
        state.isLoading || changed(active, read())) {
      queueMicrotask(() => { if (edit === active) finish(undefined, { interrupted: state.isLoading || state.viewModeEnabled }) })
      return
    }
    show({ edit: active, state })
  }
  function connect() {
    let hit: { target: EventTarget | null; id: string } | null = null
    const off = api.onPointerDown((tool, down, event) => {
      const e = down.hit.element
      hit = tool.type === "selection" && recoverable(e ?? undefined) && e && !down.resize.handleType
        ? { target: event.target, id: e.id } : null
    })
    function reopen(e: MouseEvent) {
      const last = hit
      hit = null
      if (!last || e.target !== last.target || e.button || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey ||
          edit || selectionBlocked(api.getAppState())) return
      const text = read().find(item => item.id === last.id)
      if (!recoverable(text)) return
      e.preventDefault()
      e.stopPropagation()
      const tag = text.customData!.excalidrawExtensions
      const center: Point = { x: text.x + text.width / 2, y: text.y + text.height / 2 }
      begin(text, { center, config: tag.config, radii: tag.radii }, text.originalText)
    }
    window.addEventListener("dblclick", reopen, true)
    return () => {
      off()
      window.removeEventListener("dblclick", reopen, true)
      finish(undefined, { interrupted: true })
    }
  }
  return {
    connect, sync, open, finish, input,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    read: () => view,
  }
}
