import { CaptureUpdateAction, exportToSvg, getCommonBounds, newElementWith, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import { useLayoutEffect, useRef, useState, type RefObject } from "react"

type Bounds = { left: number; top: number; right: number; bottom: number }
type Size = { version: number; nonce: number; width: number; height: number }
type Slice = { index: number; elements: ExcalidrawElement[]; revision: string; x: number; y: number }

function writable(state: AppState) {
  return !state.viewModeEnabled && !state.isLoading && !state.isResizing &&
    !state.isRotating && !state.selectedElementsAreBeingDragged && !state.editingTextElement
}

function canFit(e: ExcalidrawTextElement) {
  return !e.isDeleted && !e.locked && e.autoResize && !e.containerId &&
    !e.frameId && !e.groupIds.length && !e.angle && !e.boundElements?.length
}

// Only update the metrics of auto-sized, standalone text. Recheck every
// revision on the latest scene. The edit itself is the native history entry.
function fitText(api: ExcalidrawImperativeAPI, sizes: Map<string, Size>) {
  if (!writable(api.getAppState())) return
  const scene = api.getSceneElementsIncludingDeleted()
  let changed = false
  const elements = scene.map(e => {
    const size = sizes.get(e.id)
    if (!size || e.type !== "text" || !canFit(e) ||
        e.version !== size.version || e.versionNonce !== size.nonce) return e
    const { width, height } = size
    if (Math.abs(width - e.width) < 0.5 && Math.abs(height - e.height) < 0.5) return e
    const anchor = e.textAlign === "right" ? 1 : e.textAlign === "center" ? 0.5 : 0
    changed = true
    return newElementWith(e, { x: e.x + (e.width - width) * anchor, width, height })
  })
  if (changed) api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER })
}

const padding = 5

// Reuse scene-space bounds across pans and zooms. Weak keys do not retain
// elements after they leave the drawing. Draw may mutate a moved object.
const boundsCache = new WeakMap<ExcalidrawElement, {
  version: number; nonce: number; bounds: readonly number[]
}>()
function boundsOf(e: ExcalidrawElement) {
  const cached = boundsCache.get(e)
  if (cached && cached.version === e.version && cached.nonce === e.versionNonce) return cached.bounds
  const bounds = getCommonBounds([e])
  boundsCache.set(e, { version: e.version, nonce: e.versionNonce, bounds })
  return bounds
}

// The editor grid is not an exported scene element. Keep its phase tied to
// the scene origin when zooming and panning underneath a formula.
export function Grid({ state }: { state: AppState }) {
  const zoom = state.zoom.value
  const cell = state.gridSize * zoom
  const step = Math.max(1, state.gridStep)
  if (!state.gridModeEnabled || !Number.isFinite(cell * step) || cell < 0.5) return null
  const major: string[] = []
  const minor: string[] = []
  const half = zoom === 1 && window.devicePixelRatio === 1 ? 0.5 : 0
  function lines(offset: number, extent: number, vertical: boolean) {
    const first = Math.floor(-offset / cell)
    const last = Math.ceil((extent - offset) / cell)
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return
    for (let i = first; i <= last; i++) {
      const pos = i * cell + offset + half
      const target = i % step === 0 ? major : minor
      target.push(vertical ? "M" + pos + " 0V" + state.height : "M0 " + pos + "H" + state.width)
    }
  }
  lines(state.scrollX * zoom, state.width, true)
  lines(state.scrollY * zoom, state.height, false)
  return <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} fill="none">
    <path d={major.join(" ")} stroke="#ddd" />
    {zoom > 0.3 && <path d={minor.join(" ")} stroke="#e5e5e5"
      strokeWidth={Math.min(1, zoom)} strokeDasharray={Math.max(2, zoom * 3)} />}
  </svg>
}

// Paint only the scene fragments that intersect formula ink or source text.
// Split in the original order so a drawing between two formulas stays there.
function slices(api: ExcalidrawImperativeAPI, boxes: Bounds[], ids: Set<string>) {
  const state = api.getAppState()
  const groups: Slice[] = []
  let group: Slice | undefined
  for (const [index, e] of api.getSceneElements().entries()) {
    if (ids.has(e.id)) {
      group = undefined
      continue
    }
    if (e.id === state.editingTextElement?.id || !e.opacity ||
        e.type === "embeddable" || e.type === "iframe" || e.type === "selection") continue
    const [x, y, r, b] = boundsOf(e)
    const { x: left, y: top } = sceneCoordsToViewportCoords({ sceneX: x, sceneY: y }, state)
    const { x: right, y: bottom } = sceneCoordsToViewportCoords({ sceneX: r, sceneY: b }, state)
    const gap = (padding + e.strokeWidth) * state.zoom.value
    if (!boxes.some(box => box.left < right + gap && box.right > left - gap &&
        box.top < bottom + gap && box.bottom > top - gap)) continue
    if (!group) {
      group = { index, elements: [], revision: "", x: Infinity, y: Infinity }
      groups.push(group)
    }
    group.elements.push(e)
    group.x = Math.min(group.x, left - state.offsetLeft)
    group.y = Math.min(group.y, top - state.offsetTop)
    group.revision += e.id + "/" + e.version + "/" + e.versionNonce + ","
  }
  return groups
}

export function SceneSlice({ api, slice, zoom }: {
  api: ExcalidrawImperativeAPI; slice: Slice; zoom: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = ref.current!
    let live = true
    const files: ReturnType<typeof api.getFiles> = {}
    const elements = slice.elements.map(e => {
      if (e.type === "image" && e.fileId) {
        const file = api.getFiles()[e.fileId]
        if (file && /^data:image\//.test(file.dataURL)) files[e.fileId] = file
      }
      return { ...e, link: null, isDeleted: false as const }
    })
    void exportToSvg({
      elements, files, skipInliningFonts: true, exportPadding: padding, reuseImages: false,
      // Scene coordinates and overlay offsets are in CSS pixels, including on HiDPI screens.
      renderEmbeddables: false, appState: { exportScale: 1, exportBackground: false, exportWithDarkMode: false },
    }).then((svg: SVGSVGElement) => {
      if (!live) return
      // No remote references from an imported drawing may enter this layer.
      svg.querySelectorAll("style,script,foreignObject").forEach(node => node.remove())
      for (const node of svg.querySelectorAll("*")) {
        for (const attr of Array.from(node.attributes)) {
          if (/^on/i.test(attr.name) || /url\s*\(\s*[^#]/i.test(attr.value) ||
              (attr.localName === "href" && !/^(#|data:image\/)/.test(attr.value))) {
            node.removeAttributeNode(attr)
          }
        }
      }
      svg.setAttribute("focusable", "false")
      host.replaceChildren(svg)
    }).catch(() => { if (live) host.replaceChildren() })
    return () => { live = false }
  }, [api, slice.revision])
  return <div className="xee-scene-slice" ref={ref} style={{
    zIndex: slice.index, left: slice.x - padding * zoom, top: slice.y - padding * zoom,
    transform: "scale(" + zoom + ")",
  }} />
}

export function useComposition(root: RefObject<HTMLDivElement>, api: ExcalidrawImperativeAPI,
  items: { element: ExcalidrawTextElement }[], fontsVersion: number, readOnly: boolean) {
  const [groups, setGroups] = useState<Slice[]>([])
  useLayoutEffect(() => {
    const layer = root.current
    if (!layer) {
      setGroups(old => old.length ? [] : old)
      return
    }
    const state = api.getAppState()
    const origin = layer.getBoundingClientRect()
    const nodes = layer.querySelectorAll<HTMLElement>(".xee-math")
    const boxes: Bounds[] = []
    const sizes = new Map<string, Size>()
    const ids = new Set<string>()
    const parts: string[] = []
    const byId = new Map(items.map(item => [item.element.id, item.element]))
    for (const node of nodes) {
      const e = byId.get(node.dataset.textId!)
      if (!e) continue
      ids.add(e.id)
      const content = node.firstElementChild as HTMLElement
      const rect = node.getBoundingClientRect()
      const ink = content.getBoundingClientRect()
      // Native text can paint a small distance beyond its cached bounds.
      const source = parseFloat(getComputedStyle(node, "::before").width)
      const extra = Number.isFinite(source) ? Math.max(0, source - e.width) * state.zoom.value : 0
      const anchor = e.textAlign === "right" ? 1 : e.textAlign === "center" ? 0.5 : 0
      // Fitting shrinks the selection, but native canvas still paints each
      // source line at its original line height, even below the fitted box.
      const lines = e.text.split(/\r\n?|\n/).length
      const overflow = Math.max(0, lines * e.fontSize * e.lineHeight - e.height) * state.zoom.value
      const dx = -Math.sin(e.angle) * overflow
      const dy = Math.cos(e.angle) * overflow
      const left = Math.floor(Math.min(ink.left, rect.left - extra * anchor + Math.min(0, dx))) - 1
      const right = Math.ceil(Math.max(ink.right, rect.right + extra * (1 - anchor) + Math.max(0, dx))) + 1
      const top = Math.floor(Math.min(ink.top, rect.top + Math.min(0, dy))) - 1
      const bottom = Math.ceil(Math.max(ink.bottom, rect.bottom + Math.max(0, dy))) + 1
      boxes.push({ left, right, top, bottom })
      parts.push("M" + (left - origin.left) + " " + (top - origin.top) +
        "H" + (right - origin.left) + "V" + (bottom - origin.top) + "H" + (left - origin.left) + "Z")
      if (!readOnly && canFit(e) && content.offsetWidth && content.offsetHeight &&
          (Math.abs(content.offsetWidth - e.width) >= 0.5 || Math.abs(content.offsetHeight - e.height) >= 0.5)) {
        sizes.set(e.id, { version: e.version, nonce: e.versionNonce, width: content.offsetWidth, height: content.offsetHeight })
      }
    }
    layer.style.clipPath = parts.length ? 'path("' + parts.join(" ") + '")' : "inset(100%)"
    const next = boxes.length ? slices(api, boxes, ids) : []
    setGroups(old => !next.length && !old.length ? old : next)
    if (sizes.size && !readOnly && writable(state)) {
      const frame = requestAnimationFrame(() => fitText(api, sizes))
      return () => cancelAnimationFrame(frame)
    }
  }, [root, api, items, fontsVersion, readOnly])
  return groups
}
