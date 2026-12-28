import { locales, localeFor, type Locale } from "../i18n"
import { Button, DefaultSidebar, MainMenu, Sidebar, useI18n } from "@excalidraw/excalidraw"
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Extension } from "./extensions"
import type { Session } from "./session"
import { ExtensionHelp } from "../help/ExtensionHelp"

// The public slot supplies the editor's theme and typography to the menu.
export function Toolbar({ session, sidebar, onLocale }: {
  session: Session; sidebar: boolean; onLocale(locale: Locale): void
}) {
  // This slot is inside Excalidraw's store. Its sibling overlays are not.
  const locale = localeFor(useI18n().langCode)
  useLayoutEffect(() => onLocale(locale), [locale, onLocale])
  return <>
    <div className="xee-focus" ref={session.toolbar} tabIndex={-1} />
    {!sidebar && <FloatingTools session={session} />}
  </>
}

function useCanvasMessages() {
  return locales[localeFor(useI18n().langCode)]
}

function ToolsIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="2" />
    <rect x="14" y="3" width="7" height="7" rx="2" />
    <rect x="3" y="14" width="7" height="7" rx="2" />
    <rect x="14" y="14" width="7" height="7" rx="2" />
  </svg>
}

function ToolList({ registry, session, close }: {
  registry: readonly Extension[]
  session: Session | null
  close(): void
}) {
  const m = useCanvasMessages()
  return <div className="xee-choices">
    {registry.map(item => <MainMenu.Item key={item.title} icon={item.icon} disabled={!session} onSelect={() => {
      if (!session) return
      close()
      session.insert(item, m)
    }}>
      {m[item.title]}
    </MainMenu.Item>)}
  </div>
}

export function ExtensionSidebar({ session, registry, readOnly }: {
  session: Session | null
  registry: readonly Extension[]
  readOnly: boolean
}) {
  const m = useCanvasMessages()
  const height = useSyncExternalStore(session?.subscribe ?? (() => () => {}),
    () => session?.api.getAppState().height, () => undefined)
  // Use the existing sidebar's public slot for both the tab and its content.
  // A second DefaultSidebar can remain mounted after a desktop/mobile switch.
  return <>
    <DefaultSidebar.Trigger tab="extensions" title={m.tools} icon={<ToolsIcon />}
      style={readOnly ? { display: "none" } : undefined}>{m.tools}</DefaultSidebar.Trigger>
    <DefaultSidebar.TabTriggers>
      <Sidebar.TabTrigger tab="extensions" title={m.extensions} aria-label={m.tools}
        style={readOnly ? { display: "none" } : undefined}>
        <ToolsIcon />
      </Sidebar.TabTrigger>
      <Sidebar.Tab tab="extensions" className="xee-tab" style={{ maxHeight: height && Math.max(0, height - 68) }}>
        <ToolList registry={registry} session={readOnly ? null : session}
          close={() => session?.api.toggleSidebar({ name: null })} />
      </Sidebar.Tab>
    </DefaultSidebar.TabTriggers>
  </>
}

function FloatingTools({ session }: { session: Session }) {
  const m = useCanvasMessages()
  const blocked = useSyncExternalStore(session.subscribe, () => {
    const state = session.api.getAppState()
    return !!state.openDialog || state.viewModeEnabled
  })
  const [expanded, expand] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!expanded) return
    if (blocked) {
      expand(false)
      return
    }
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) expand(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        expand(false)
        session.toolbar.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener("pointerdown", outside, true)
    document.addEventListener("keydown", escape, true)
    return () => {
      document.removeEventListener("pointerdown", outside, true)
      document.removeEventListener("keydown", escape, true)
    }
  }, [expanded, session, blocked])
  if (blocked) return null
  return <div className="xee-strip">
    <div className="xee-tools" ref={menu}>
      <Button type="button" className="xee-action" aria-label={m.tools} title={m.tools}
        aria-expanded={expanded} onSelect={() => expand(!expanded)}>
        <ToolsIcon />
      </Button>
      {expanded && <div className="xee-menu">
        <ToolList registry={session.registry} session={session} close={() => expand(false)} />
      </div>}
    </div>
  </div>
}

export function Overlay({ session }: { session: Session }) {
  const { active, panel } = useSyncExternalStore(session.subscribe, session.read, session.read)
  const state = session.api.getAppState()
  const host = useRef<HTMLDivElement>(null)
  const visible = !!active && !state.openDialog && !state.viewModeEnabled
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    // This sibling of the canvas is outside Draw's wheel handler. React's
    // passive onWheel cannot cancel browser zoom, so listen on our own UI.
    function preventPageZoom(event: WheelEvent) {
      if (!event.ctrlKey) return
      event.preventDefault()
      event.stopPropagation()
    }
    node.addEventListener("wheel", preventPageZoom, { passive: false })
    return () => node.removeEventListener("wheel", preventPageZoom)
  }, [visible])
  function focusCanvas() { session.toolbar.current?.focus({ preventScroll: true }) }
  const help = !state.openDialog && !state.openSidebar && !state.zenModeEnabled && !state.viewModeEnabled &&
    <ExtensionHelp theme={state.theme} />
  if (!visible) return help
  return <>{help}<div className="xee-host" data-xee-canvas={session.api.id} ref={host}>
    <div className="xee-layer" key={active.group.groupId} data-theme={state.theme}
      data-xee-follow={state.selectedElementsAreBeingDragged || undefined}
      onPointerDownCapture={event => {
        if (event.target instanceof Element && event.target.closest(".xee-handle")) focusCanvas()
      }}
      onBlur={event => {
        // Enter blurs a field without moving to another input. Give native
        // undo/redo back to the editor, preserving ordinary tab navigation.
        if (!event.relatedTarget && event.currentTarget.ownerDocument.hasFocus()) focusCanvas()
      }}>
      {active.group.render({
        api: session.api, panel: panel && !state.openSidebar, revision: active.revision,
        menuOpen: !!state.openSidebar,
        focusCanvas, openPanel: session.openPanel, closePanel: session.closePanel, panelAnchor: session.panelAnchor,
        commit: (change, derived) => session.commit(active.revision, change, derived),
      })}
    </div>
  </div></>
}
