import { useLayoutEffect, useRef, useState, type PointerEvent } from "react"
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw"
import type { EditContext } from "../core/extensions"
import { axisEnd, isRadarConfig, projectValue, type RadarConfig } from "./model"
import { type Radar, updateRadar } from "./elements"
import { Panel } from "./Panel"
import { Preview } from "./Preview"

type Drag = {
  id: number
  index: number
  start: RadarConfig
  target: HTMLButtonElement
}

function release(drag: Drag | null) {
  if (drag?.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id)
}

export function RadarEditor({ api, instance, panel, closePanel, commit }: EditContext & { instance: Radar }) {
  const { center, radius, config } = instance
  const [draft, change] = useState(config)
  const drag = useRef<Drag | null>(null)
  const state = api.getAppState()
  const valid = isRadarConfig(draft)
  const changed = (next: RadarConfig) => JSON.stringify(next) !== JSON.stringify(config)
  function apply(next: RadarConfig) {
    if (isRadarConfig(next) && changed(next)) commit(scene => updateRadar(scene, instance, next))
    closePanel()
  }
  function cancelDrag() {
    const current = drag.current
    if (current) {
      drag.current = null
      release(current)
      change(current.start)
    }
  }
  function cancel() {
    cancelDrag()
    change(config)
    closePanel()
  }

  useLayoutEffect(() => {
    if (!panel && !drag.current) change(config)
  }, [panel, config])

  useLayoutEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing || !(drag.current || panel)) return
      e.preventDefault()
      e.stopPropagation()
      if (drag.current) cancelDrag()
      else cancel()
    }
    window.addEventListener("keydown", escape, true)
    window.addEventListener("blur", cancelDrag)
    return () => {
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("blur", cancelDrag)
    }
  })
  useLayoutEffect(() => () => {
    const current = drag.current
    drag.current = null
    release(current)
  }, [])

  function start(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (e.button !== 0 || !e.isPrimary || drag.current || !valid) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, target: e.currentTarget, index, start: draft }
  }
  function move(e: PointerEvent<HTMLButtonElement>, finish: boolean) {
    const current = drag.current
    if (!current || current.id !== e.pointerId) return
    const { index, start } = current
    const end = axisEnd(center, radius, index, start.dims.length)
    const point = viewportCoordsToSceneCoords(e, api.getAppState())
    const value = projectValue(center, end, point)
    const next = { ...start, dims: start.dims.map((d, i) => i === index ? { ...d, value } : d) }
    if (finish) {
      drag.current = null
      release(current)
      if (!panel) {
        change(config)
        apply(next)
        return
      }
    }
    if (draft.dims[index].value !== value) change(next)
  }
  const shown = valid ? draft : config
  return <>
    {changed(shown) && <Preview instance={instance} draft={shown} state={state} />}
    {shown.dims.map(({ name, value }, i) => {
      const point = axisEnd(center, radius * value / 100, i, shown.dims.length)
      const view = sceneCoordsToViewportCoords({ sceneX: point.x, sceneY: point.y }, state)
      return <button type="button" key={i} data-testid={`radar-handle-${i}`}
        className="xee-handle" aria-label={`${name} ${value}`} title={`${name} ${value}`}
        style={{ left: view.x - state.offsetLeft, top: view.y - state.offsetTop, color: shown.color }}
        onPointerDown={e => start(e, i)} onPointerMove={e => move(e, false)}
        onPointerUp={e => move(e, true)} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
        onClick={e => e.stopPropagation()} />
    })}
    {panel && <Panel draft={draft} change={change} cancel={cancel} apply={() => apply(draft)} />}
  </>
}
