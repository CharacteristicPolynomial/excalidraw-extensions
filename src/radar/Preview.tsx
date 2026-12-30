import { useLayoutEffect, useRef } from "react"
import { exportToSvg, getCommonBounds, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { Radar } from "./elements"

// Use the engine's own renderer in a temporary overlay. Drafts never enter
// the scene, autosave, clipboard, history, or a concurrent host update.
export function Preview({ instance, draft, state, hideId }: {
  instance: Radar; draft: Radar["members"]; state: AppState; hideId?: string
}) {
  const node = useRef<HTMLDivElement>(null)
  const drawing = useRef<HTMLDivElement>(null)
  const padding = 5
  const [left, top, right, bottom] = getCommonBounds([...instance.members, ...draft])
  useLayoutEffect(() => {
    const host = node.current!
    let cancelled = false
    const frame = requestAnimationFrame(async () => {
      const elements = draft
        .map(e => ({ ...e, opacity: e.id === hideId ? 0 : e.opacity,
          link: null, boundElements: null, isDeleted: false as const }))
      const [x, y] = getCommonBounds(elements)
      const origin = sceneCoordsToViewportCoords({ sceneX: left - padding, sceneY: top - padding }, state)
      const svg = await exportToSvg({
        elements, files: null, skipInliningFonts: true, exportPadding: padding,
        appState: { exportScale: 1, exportBackground: false, exportWithDarkMode: false },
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
      drawing.current!.replaceChildren(svg)
    })
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  }, [draft, state, hideId, left, top, right, bottom])
  return <div ref={node} className="xee-preview" aria-hidden="true">
    <div ref={drawing} />
  </div>
}
