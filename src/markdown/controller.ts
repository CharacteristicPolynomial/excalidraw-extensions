import { CaptureUpdateAction } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { ExcalidrawImageElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import type { Elements } from "../core/extensions"
import { selectionBlocked } from "../core/picking"
import { format } from "../i18n"
import { en, type Messages } from "../i18n/locales/en"
import { defaultStyle, documentOf, draftStyle, editImage, makeImage, markText, standalone, svgFile,
  type Appearance } from "./model"
import { color } from "./options"
import { renderMarkdown } from "./render"

type Capture = (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction]
type Hit = { id: string; target: EventTarget | null }
type Existing = NonNullable<ReturnType<typeof documentOf>>
type Edit = { id: string; style: Appearance; prior?: Existing }

function selected(elements: Elements, state: AppState) {
  if (selectionBlocked(state, true) || state.croppingElementId) return
  const ids = Object.keys(state.selectedElementIds).filter(id => state.selectedElementIds[id])
  if (ids.length === 1) return elements.find(e => e.id === ids[0])
}

export function createMarkdown(api: ExcalidrawImperativeAPI, focus: () => void) {
  const jobs = new Map<string, symbol>()
  const listeners = new Set<() => void>()
  let armed: { existing: Set<string>; tool?: AppState["activeTool"] } | null = null
  let current: Edit | null = null
  let hit: Hit | null = null
  let entering: Existing | undefined
  let connected = false
  let m: Messages = en
  const find = (id: string) => api.getSceneElements().find(e => e.id === id)
  const writable = () => connected && !api.getAppState().viewModeEnabled && !api.getAppState().isLoading
  function setCurrent(next: Edit | null) {
    if (current === next) return
    current = next
    listeners.forEach(listener => listener())
  }
  function replace(next: ExcalidrawTextElement | ExcalidrawImageElement, captureUpdate: Capture) {
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map(e => e.id === next.id ? next : e),
      captureUpdate,
    })
  }

  // The native text transaction owns the undo step on blur.
  async function render(element: ExcalidrawTextElement, source: string, style: Appearance) {
    const { id, version, versionNonce } = element
    const job = Symbol()
    jobs.set(id, job)
    function latest() {
      if (!writable() || jobs.get(id) !== job || api.getAppState().editingTextElement?.id === id) return
      const live = find(id)
      if (live?.version === version && live.versionNonce === versionNonce && standalone(live)) return live
    }
    try {
      const result = await renderMarkdown(source, style, m)
      const live = latest()
      if (!live) return
      const file = svgFile(result.svg)
      const next = makeImage(live, source, style, result, file.id)
      // addFiles scans the existing scene for uncached images. Register both
      // in this turn so the image decodes immediately, before the next paint.
      replace(next, CaptureUpdateAction.NEVER)
      api.addFiles([file])
      const error = result.diagnostics[0]
      if (error) api.setToast({ message: format(m.line, error.line) + " · " + error.message })
    } catch {
      if (latest()) api.setToast({ message: m.mdFailed })
    } finally {
      if (jobs.get(id) === job) jobs.delete(id)
    }
  }

  function finish(edit: Edit) {
    if (!writable() || api.getAppState().editingTextElement?.id === edit.id) return
    const live = find(edit.id)
    if (!standalone(live) || !draftStyle(live) || !live.originalText.trim()) return
    const prior = edit.prior
    const { style } = edit
    // A resized image uses a scaled font in the temporary editor. Keep its
    // exact scale unless the user explicitly chose a different font size.
    const originalSize = Math.max(8, Math.min(96, style.fontSize * style.sx))
    const appearance = {
      ...style,
      color: color.test(live.strokeColor) ? live.strokeColor : style.color,
      fontSize: originalSize === live.fontSize ? style.fontSize : Math.max(8, Math.min(96, live.fontSize / style.sx)),
    }
    if (prior?.data.options.hand && prior.data.source === live.originalText && style.color === appearance.color &&
        style.fontSize === appearance.fontSize && prior.image.fileId && api.getFiles()[prior.image.fileId]) {
      replace(makeImage(live, live.originalText, edit.style, prior.data, prior.image.fileId), CaptureUpdateAction.NEVER)
    } else void render(live, live.originalText, appearance)
  }
  function sync(state: AppState) {
    if (!connected || state.viewModeEnabled || state.isLoading) {
      armed = null
      setCurrent(null)
      jobs.clear()
      return
    }
    const editing = state.editingTextElement
    if (current && current.id !== editing?.id) {
      const edit = current
      setCurrent(null)
      queueMicrotask(() => finish(edit))
    }
    if (editing) {
      const fresh = armed && !armed.existing.has(editing.id)
      armed = null
      if (!current && standalone(editing)) {
        const saved = draftStyle(editing)
        if (saved || (fresh && !editing.customData?.excalidrawExtensions)) {
          const style = saved ?? defaultStyle(editing)
          setCurrent({ id: editing.id, style, prior: entering?.image.id === editing.id ? entering : undefined })
          entering = undefined
          jobs.delete(editing.id)
          if (!saved) queueMicrotask(() => {
            if (!writable() || current?.id !== editing.id || api.getAppState().editingTextElement?.id !== editing.id) return
            const text = find(editing.id)
            if (!standalone(text) || text.customData?.excalidrawExtensions) return
            const tagged = markText(text, style)
            api.updateScene({
              elements: api.getSceneElementsIncludingDeleted().map(e => e.id === tagged.id ? tagged : e),
              appState: { editingTextElement: tagged },
              captureUpdate: CaptureUpdateAction.EVENTUALLY,
            })
          })
        }
      }
    } else if (armed) {
      // Selecting native T again also yields type "text". Draw replaces its
      // activeTool on reselection, but retains it across pointer moves and pan.
      if (state.activeTool.type !== "text" || (armed.tool && armed.tool !== state.activeTool)) armed = null
      else armed.tool = state.activeTool
    }
  }

  // Only the second click on our own SVG changes the element under the
  // pointer. The unmodified dblclick then opens Draw's native text editor.
  function doubleClick(event: MouseEvent) {
    const last = hit
    hit = null
    if (!last || last.target !== event.target || !writable() || event.button !== 0 ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const doc = documentOf(selected(api.getSceneElements(), api.getAppState()))
    if (!doc || doc.image.id !== last.id) return
    jobs.delete(last.id)
    entering = doc
    replace(editImage(doc.image, doc.data, doc.style), CaptureUpdateAction.EVENTUALLY)
  }
  function connect() {
    connected = true
    const off = api.onPointerDown((tool, down, event) => {
      const doc = tool.type === "selection" && documentOf(down.hit.element ?? undefined)
      hit = doc && event.isPrimary && !down.resize.handleType ? { id: doc.image.id, target: event.target } : null
    })
    window.addEventListener("dblclick", doubleClick, true)
    return () => {
      connected = false
      entering = undefined
      armed = hit = null
      setCurrent(null)
      jobs.clear()
      off()
      window.removeEventListener("dblclick", doubleClick, true)
    }
  }

  return {
    connect, sync, isEditing: () => current !== null,
    editingId: () => current?.id ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    locale(messages: Messages) { m = messages },
    start() {
      if (!writable()) return
      focus()
      armed = { existing: new Set(api.getSceneElements().map(e => e.id)) }
      api.setActiveTool({ type: "text" })
    },
  }
}
