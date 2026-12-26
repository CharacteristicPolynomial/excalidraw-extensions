import { useLayoutEffect, useRef } from "react"
import { exportToSvg, getCommonBounds, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState } from "@excalidraw/excalidraw/types"
import { updateRadar, type Radar } from "./elements"
import type { RadarConfig } from "./model"

// Use the engine's own renderer in a temporary overlay. Drafts never enter
// the scene, autosave, clipboard, history, or a concurrent host update.
export function Preview({ instance, draft, state }: {
  instance: Radar; draft: RadarConfig; state: AppState
}) {
  const node = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = node.current!
    let cancelled = false
    const frame = requestAnimationFrame(async () => {
      const elements = updateRadar(instance.members, instance, draft)
        .filter(e => !e.isDeleted)
        .map(e => ({ ...e, link: null, boundElements: null, isDeleted: false as const }))
      const [x, y] = getCommonBounds(elements)
      const [left, top, right, bottom] = getCommonBounds([...instance.members, ...elements])
      const padding = 5
      const origin = sceneCoordsToViewportCoords({ sceneX: left - padding, sceneY: top - padding }, state)
      const svg = await exportToSvg({
        elements, files: null, skipInliningFonts: true, exportPadding: padding,
        appState: { exportBackground: false, exportWithDarkMode: false },
      })
      if (cancelled) return
      const rect = host.parentElement!.getBoundingClientRect()
      Object.assign(host.style, {
        left: origin.x - rect.left + "px", top: origin.y - rect.top + "px",
        width: right - left + padding * 2 + "px", height: bottom - top + padding * 2 + "px",
        transform: "scale(" + state.zoom.value + ")", backgroundColor: state.viewBackgroundColor,
        filter: state.theme === "dark" ? "invert(93%) hue-rotate(180deg)" : "",
      })
      Object.assign(svg.style, { position: "absolute", left: x - left + "px", top: y - top + "px" })
      host.replaceChildren(svg)
    })
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  }, [draft, instance, state])
  return <div ref={node} className="xee-preview" aria-hidden="true" />
}
