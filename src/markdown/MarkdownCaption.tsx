import { useLayoutEffect, useRef, useSyncExternalStore } from "react"
import { SourceCaption } from "../core/SourceCaption"
import type { Session } from "../core/session"

// Work in viewport coordinates so zoom and the native editor's transform
// are already included. Measure the caption's own offset from its anchor.
function position(anchor: HTMLElement, editor: HTMLTextAreaElement) {
  const layer = anchor.parentElement!
  const bounds = layer.getBoundingClientRect()
  const box = editor.getBoundingClientRect()
  const label = anchor.firstElementChild!.getBoundingClientRect()
  const origin = anchor.getBoundingClientRect()
  const left = Math.max(bounds.left, 0) + 2
  const right = Math.min(bounds.right, window.innerWidth) - 2
  const top = Math.max(bounds.top, 0) + 2
  const bottom = Math.min(bounds.bottom, window.innerHeight) - 2
  if (box.right < left || box.left > right || box.bottom < top || box.top > bottom ||
      right - left < label.width || bottom - top < label.height) {
    anchor.style.visibility = "hidden"
    return
  }
  let x = box.left
  let y = box.top - label.height - 7
  if (y < top) {
    y = box.bottom + 7
    if (y + label.height > bottom) {
      y = Math.max(top, box.top)
      x = box.right + 7 + label.width <= right ? box.right + 7 : box.left - label.width - 7
    }
  }
  const dx = Math.max(left, Math.min(x, right - label.width)) - bounds.left - (label.left - origin.left)
  const dy = Math.min(y, bottom - label.height) - bounds.top - (label.top - origin.top)
  anchor.style.left = dx * layer.clientWidth / bounds.width + "px"
  anchor.style.top = dy * layer.clientHeight / bounds.height + "px"
  anchor.style.visibility = "visible"
}

export function MarkdownCaption({ session }: { session: Session }) {
  const { subscribe, editingId } = session.markdown
  const id = useSyncExternalStore(subscribe, editingId, editingId)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!id) return
    const anchor = ref.current!
    const layer = anchor.parentElement!
    const root = layer.parentElement!
    let editor: HTMLTextAreaElement | null = null
    function move() {
      if (editor && editor === root.ownerDocument.activeElement && session.markdown.editingId() === id) {
        position(anchor, editor)
      } else anchor.style.visibility = "hidden"
    }
    const resize = new ResizeObserver(move)
    const style = new MutationObserver(move)
    // Focus can arrive either before or after onChange identifies the
    // Markdown edit. Only observe the focused textarea in this canvas.
    function focus() {
      const active = root.ownerDocument.activeElement
      const next = active instanceof HTMLTextAreaElement && root.contains(active) ? active : null
      if (next !== editor) {
        if (editor) resize.unobserve(editor)
        style.disconnect()
        editor = next
        if (editor) {
          resize.observe(editor)
          style.observe(editor, { attributes: true, attributeFilter: ["style"] })
        }
      }
      move()
    }
    resize.observe(layer)
    resize.observe(anchor.firstElementChild!)
    root.addEventListener("focusin", focus, true)
    root.addEventListener("focusout", focus, true)
    window.addEventListener("scroll", move, true)
    window.addEventListener("resize", move)
    focus()
    return () => {
      root.removeEventListener("focusin", focus, true)
      root.removeEventListener("focusout", focus, true)
      window.removeEventListener("scroll", move, true)
      window.removeEventListener("resize", move)
      resize.disconnect()
      style.disconnect()
    }
  }, [session, id])
  if (!id) return null
  return <div className="xee-layer" data-theme={session.api.getAppState().theme}>
    <div ref={ref} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", visibility: "hidden" }}>
      <SourceCaption tool="markdown" />
    </div>
  </div>
}
