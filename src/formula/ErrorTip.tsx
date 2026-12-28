import { useMessages } from "../i18n"
import { useLayoutEffect, useRef } from "react"

// Measure only the extension's marks. The canvas and the native textarea
// keep all input, selection, hit testing and caret behavior.
export function ErrorTip({ theme, editing }: { theme: string; editing?: string }) {
  const messages = useMessages()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const tip = ref.current!
    const host = tip.parentElement!
    const origin = host.getBoundingClientRect()
    const marks = Array.from(host.querySelectorAll<HTMLElement>("[data-xee-error]"))
    const regions = marks.flatMap(mark => Array.from(mark.getClientRects(), rect => ({ mark, rect })))
      .filter(({ rect: r }) => r.right > origin.left && r.left < origin.right && r.bottom > origin.top && r.top < origin.bottom)
    const current = regions.find(r => editing && r.mark.closest<HTMLElement>("[data-text-id]")?.dataset.textId === editing)
    function show(region?: typeof regions[number]) {
      tip.hidden = !region
      if (!region) return
      const { mark, rect } = region
      tip.textContent = mark.dataset.xeeError!
      const center = (rect.left + rect.right) / 2 - origin.left
      const left = Math.max(4, Math.min(origin.width - tip.offsetWidth - 4, center - tip.offsetWidth / 2))
      const bottom = rect.bottom - origin.top + 9
      const above = bottom + tip.offsetHeight > origin.height - 4
      tip.style.left = left + "px"
      tip.style.top = (above ? Math.max(4, rect.top - origin.top - tip.offsetHeight - 9) : bottom) + "px"
      tip.style.setProperty("--xee-arrow", Math.max(10, Math.min(tip.offsetWidth - 10, center - left)) + "px")
      tip.toggleAttribute("data-above", above)
    }
    let active = current ?? (editing ? undefined : regions[0])
    show(active)
    const target = (e: PointerEvent) => regions.find(({ rect: r }) =>
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom + 5)
    function move(e: PointerEvent) {
      const next = target(e)
      if (next && next !== active) show(active = next)
    }
    function dismiss(e: PointerEvent) {
      active = target(e)
      show(active)
    }
    document.addEventListener("pointermove", move, { passive: true })
    document.addEventListener("pointerdown", dismiss, true)
    return () => {
      document.removeEventListener("pointermove", move)
      document.removeEventListener("pointerdown", dismiss, true)
    }
  })
  return <div className="xee-formula-error" ref={ref} role="status" data-theme={theme} aria-label={messages.textMath} />
}
