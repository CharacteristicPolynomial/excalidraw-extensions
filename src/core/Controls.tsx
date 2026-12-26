import { useEffect, useState, useSyncExternalStore } from "react"
import type { Session } from "./session"

export function Toolbar({ session }: { session: Session }) {
  const { active, panel } = useSyncExternalStore(session.subscribe, session.read, session.read)
  const [expanded, expand] = useState(false)
  const menu = session.toolbar
  useEffect(() => {
    if (!expanded) return
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) expand(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        expand(false)
      }
    }
    document.addEventListener("pointerdown", outside, true)
    document.addEventListener("keydown", escape, true)
    return () => {
      document.removeEventListener("pointerdown", outside, true)
      document.removeEventListener("keydown", escape, true)
    }
  }, [expanded, menu])
  return <div className="xee-tools" ref={menu} tabIndex={-1} data-theme={session.api.getAppState().theme}>
    {active && <button type="button" aria-expanded={panel} className="xee-action xee-accent"
      onClick={() => session.setPanel(!panel)}>编辑{active.extension.title}</button>}
    <button type="button" className="xee-action" aria-expanded={expanded} onClick={() => expand(!expanded)}>
      增强工具
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none"/>
      </svg>
    </button>
    {expanded && <div className="xee-menu">
      {session.registry.map(item => <button type="button" key={item.title} onClick={() => {
        expand(false)
        session.insert(item)
      }}>{item.icon}{item.title}</button>)}
    </div>}
  </div>
}

export function Overlay({ session }: { session: Session }) {
  const { active, panel } = useSyncExternalStore(session.subscribe, session.read, session.read)
  if (!active) return null
  return <div className="xee-layer" key={active.revision} data-theme={session.api.getAppState().theme}>
    {active.group.render({
      api: session.api, panel,
      closePanel: () => session.setPanel(false),
      commit: change => session.commit(active.revision, change),
    })}
  </div>
}
