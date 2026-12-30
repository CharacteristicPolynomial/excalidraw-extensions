import { ToolOptions } from "../core/ToolOptions"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Session } from "../core/session"
import type { Messages } from "../i18n/locales/en"

const paths = {
  annotate: "M14 5l5 5m-15 10 2-6L16.5 3.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L10 18l-6 2ZM13 21q4-3 8-1",
  pen: "M13.5 5.5l5 5M4 20l1.3-6.3L16 3a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L10.3 18.7 4 20Zm1.5-6 4.5 4.5",
  highlighter: "m17 3-9 9 6 6 8-8M8 12l-2 3 5 5 3-2M7 16l-4 4h5l1.5-1.5M12 8l6 6",
  clear: "M13 9l6-6m-8 4 5 5-2.5 2.5-5-5L11 7ZM8.5 9.5C8 13 5 14 2 14c.7 4 5 7 11 7-1.5-2-1.2-4 .5-6.5M8 16.5l-1 2M16 21h5",
  arrow: "m6 9 6 6 6-6",
  done: "m5 12 4.5 4.5L19.5 6.5",
}

export function InkIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

function ClearMenu({ session, m, mine, total }: { session: Session; m: Messages; mine: number; total: number }) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { annotations } = session
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!menu.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return
      e.stopPropagation()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener("pointerdown", outside, true)
    document.addEventListener("keydown", escape, true)
    return () => {
      document.removeEventListener("pointerdown", outside, true)
      document.removeEventListener("keydown", escape, true)
    }
  }, [open])
  const counts = [mine, total]
  return <div className="xee-ink-clear" ref={menu}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button type="button" className="xee-ink-sweep" title={m.clearMine} aria-label={m.clearMine} disabled={!mine}
      onClick={() => { setOpen(false); annotations.clear(true) }}><InkIcon name="clear" /></button>
    <button type="button" className="xee-ink-expand" ref={trigger} title={m.clearInk} aria-label={m.clearInk}
      aria-expanded={open} onClick={() => setOpen(!open)}><InkIcon name="arrow" /></button>
    {open && <div className="xee-ink-options">
      {([m.clearMine, m.clearAll]).map((label, i) =>
        <button type="button" key={label} disabled={!counts[i]} aria-label={label}
          onClick={() => { setOpen(false); annotations.clear(i === 0) }}>
          {label}<span aria-hidden="true">{counts[i]}</span>
        </button>)}
    </div>}
  </div>
}

export function AnnotationBar({ session, m }: { session: Session; m: Messages }) {
  const { annotations } = session
  const palette = useSyncExternalStore(annotations.subscribe, annotations.read, annotations.read)
  if (!palette || palette.hidden) return null
  return <ToolOptions label={m.annotate}>
    {(["pen", "highlighter"] as const).map(tool =>
      <button key={tool} type="button" title={m[tool]} aria-label={m[tool]} aria-pressed={palette.brush === tool}
        onClick={() => annotations.change(tool)}><InkIcon name={tool} /></button>)}
    <span className="xee-options-gap" />
    <ClearMenu session={session} m={m} mine={palette.mine} total={palette.total} />
    <button type="button" title={m.finishInk + " (Esc)"} aria-label={m.finishInk}
      onClick={annotations.done}><InkIcon name="done" /></button>
  </ToolOptions>
}
