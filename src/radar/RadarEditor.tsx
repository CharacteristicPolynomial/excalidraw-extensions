import { useMessages, format } from "../i18n"
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw"
import type { EditContext } from "../core/extensions"
import { axisEnd, dataColor, isRadarConfig, MAX_DIMENSIONS, projectValue, type RadarConfig } from "./model"
import { type Radar, type RingPairs, updateRadar } from "./elements"
import { Panel } from "./Panel"
import { Preview } from "./Preview"
import { GraphTools } from "./GraphTools"
import { InlineField, type Field } from "./InlineField"

// No drawing data is kept here. Only native undo needs the relationship
// between successive line/ellipse replacements within a single editor.
const ringPairs = new WeakMap<EditContext["api"], RingPairs>()

type Drag = {
  id: number
  index: number
  x: number
  y: number
  moved: boolean
  target: HTMLButtonElement
}

function release(drag: Drag | null) {
  if (drag?.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id)
}

export function RadarEditor({ api, instance, revision, menuOpen, panel, panelAnchor, openPanel, closePanel, focusCanvas, commit }:
  EditContext & { instance: Radar }) {
  const m = useMessages()
  const { center, radius, config } = instance
  const [preview, show] = useState<RadarConfig | null>(null)
  const drag = useRef<Drag | null>(null)
  const [field, setField] = useState<Field | null>(null)
  const pending = useRef<{ field: Field; config: RadarConfig } | null>(null)
  const state = api.getAppState()
  const native = state.contextMenu
  const shown = preview && isRadarConfig(preview) ? preview : config
  const elements = useMemo(() => shown === config ? instance.members :
    updateRadar(instance.members, instance, shown).filter(e => !e.isDeleted), [instance, shown, config])
  const current = field && elements.find(e => {
    const tag = e.customData?.excalidrawExtensions
    return tag?.role === field.role && tag?.index === field.index
  })
  function begin(next: Field) {
    show(null)
    setField(next)
  }

  function insert() {
    if (config.dims.length >= MAX_DIMENSIONS) return
    const dims = config.dims.slice()
    let n = dims.length + 1
    while (dims.some(d => d.name === format(m.dimension, n))) n++
    dims.push({ name: format(m.dimension, n), value: 50 })
    const next = { ...config, dims }
    pending.current = { field: { role: "label", index: dims.length - 1 }, config: next }
    apply(next)
  }

  function edited(field: Field, text: string): RadarConfig {
    const dims = config.dims.map((d, i) => i !== field.index ? d :
      field.role === "label" ? { ...d, name: text.trim() } : { ...d, value: Number(text) })
    return { ...config, dims }
  }

  function finish(value: string | null, advance: boolean) {
    setField(null)
    show(null)
    if (!advance) focusCanvas()
    if (!field || value === null) return
    const next = edited(field, value)
    const following: Field = field.role === "label" && config.showValues
      ? { role: "value", index: field.index }
      : { role: "label", index: (field.index + 1) % config.dims.length }
    if (JSON.stringify(config) !== JSON.stringify(next)) {
      pending.current = advance ? { field: following, config: next } : null
      apply(next)
    } else if (advance) setField(following)
  }

  // The native inspector changes fonts in-place around each text's own anchor.
  // Reposition the pairs once per style transition of a continuously selected
  // group. Do not rewrite an imported drawing, or add another undo step.
  const first = instance.members.find(e => e.type === "text" &&
    e.customData?.excalidrawExtensions.role === "label" && e.customData.excalidrawExtensions.index === 0)
  const polygon = instance.members.find(e => e.customData?.excalidrawExtensions.role === "polygon")!
  const marker = instance.members.find(e => e.customData?.excalidrawExtensions.role === "marker")
  const ink = dataColor(shown)
  const styleKey = first?.type === "text" ? JSON.stringify([
    first.id, first.fontSize, first.fontFamily, first.textAlign,
    config.color, polygon.opacity, polygon.strokeColor, polygon.backgroundColor, config.fill, config.roughness,
    marker?.backgroundColor, marker?.fillStyle, marker?.strokeWidth, marker?.strokeStyle, marker?.roughness,
    instance.members.find(e => e.customData?.excalidrawExtensions.role === "ring")?.backgroundColor,
  ]) : ""
  const rounded = !!instance.members.find(e => e.customData?.excalidrawExtensions.role === "axis")?.roundness
  const polygonRounded = !!polygon.roundness
  const previousCorners = useRef(rounded)
  const previousPolygon = useRef(polygonRounded)
  const previousStyle = useRef(styleKey)
  useLayoutEffect(() => {
    const cornersChanged = previousCorners.current !== rounded
    const curveChanged = previousPolygon.current !== polygonRounded
    previousPolygon.current = polygonRounded
    if (styleKey === previousStyle.current && !cornersChanged && !curveChanged) return
    previousCorners.current = rounded
    previousStyle.current = styleKey
    const next = { ...config }
    if (cornersChanged) {
      // Keep native redo reachable if undo removes the selected chart
      // (and thereby unmounts the corner button that owned focus).
      focusCanvas()
      if (rounded) next.grid = "circle"
      else delete next.grid
    }
    commit(scene => {
      let pairs = ringPairs.get(api)
      if (!pairs) ringPairs.set(api, pairs = new Map())
      return updateRadar(scene, instance, next, true, pairs)
    }, true)
  }, [styleKey, rounded, polygonRounded, commit, instance, config, focusCanvas, api])

  function apply(next: RadarConfig) {
    show(null)
    if (isRadarConfig(next) && JSON.stringify(next) !== JSON.stringify(config)) {
      commit(scene => updateRadar(scene, instance, next))
    }
  }

  function cancelDrag() {
    const current = drag.current
    if (!current) return
    drag.current = null
    release(current)
    show(null)
  }

  useLayoutEffect(() => {
    show(null)
    const request = pending.current
    pending.current = null
    setField(request && JSON.stringify(request.config) === JSON.stringify(config) ? request.field : null)
    return () => {
      const current = drag.current
      drag.current = null
      release(current)
    }
  }, [revision])

  useLayoutEffect(() => {
    if (!panel && !drag.current) show(null)
  }, [panel])

  useLayoutEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing || !drag.current) return
      e.preventDefault()
      e.stopPropagation()
      cancelDrag()
    }
    window.addEventListener("keydown", escape, true)
    window.addEventListener("blur", cancelDrag)
    return () => {
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("blur", cancelDrag)
    }
  })

  function start(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId, target: e.currentTarget, index, x: e.clientX, y: e.clientY, moved: false,
    }
  }

  function move(e: PointerEvent<HTMLButtonElement>, finish: boolean) {
    const current = drag.current
    if (!current || current.id !== e.pointerId) return
    current.moved ||= Math.hypot(e.clientX - current.x, e.clientY - current.y) >= 3
    if (finish) {
      drag.current = null
      release(current)
    }
    if (!current.moved) {
      if (finish && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) openPanel()
      return
    }
    const { index } = current
    const end = axisEnd(center, radius, index, config.dims.length)
    const point = viewportCoordsToSceneCoords(e, api.getAppState())
    const value = projectValue(center, end, point)
    const next = { ...config, dims: config.dims.map((d, i) => i === index ? { ...d, value } : d) }
    if (finish) apply(next)
    else if (preview?.dims[index].value !== value) show(next)
  }

  if (native) return null
  return <>
    {shown !== config && <Preview instance={instance} draft={elements} state={state} hideId={current?.id} />}
    {shown.dims.map(({ name, value }, i) => {
      const point = axisEnd(center, radius * value / 100, i, shown.dims.length)
      const view = sceneCoordsToViewportCoords({ sceneX: point.x, sceneY: point.y }, state)
      return <button type="button" key={i} data-testid={`radar-handle-${i}`}
        className="xee-handle" aria-label={`${name} ${value}`}
        style={{ left: view.x - state.offsetLeft, top: view.y - state.offsetTop, color: ink }}
        onPointerDown={e => start(e, i)} onPointerMove={e => move(e, false)}
        onPointerUp={e => move(e, true)} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
        onClick={e => {
          e.stopPropagation()
          if (e.detail === 0) begin({ role: config.showValues ? "value" : "label", index: i })
        }} />
    })}
    {!menuOpen && !field && !preview && <GraphTools api={api} chart={instance} state={state}
      edit={begin} panel={panel ? panelAnchor : undefined}
      remove={index => apply({ ...config, dims: config.dims.filter((_, i) => i !== index) })} />}
    {field && current?.type === "text" && <InlineField key={current.id} element={current}
      state={state} field={field} onFinish={finish}
      onPreview={v => show(v === null ? null : edited(field, v))} />}
    {panel && <Panel state={state} chart={instance} draft={shown} change={apply} preview={show}
      revision={revision} anchor={panelAnchor} insert={insert} close={closePanel} />}
  </>
}
