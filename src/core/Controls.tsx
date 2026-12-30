import { locales, localeFor, type Locale } from "../i18n"
import { Button, DefaultSidebar, exportToSvg, getCommonBounds, MainMenu, Sidebar, useI18n } from "@excalidraw/excalidraw"
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Extension } from "./extensions"
import type { Session } from "./session"
import { ExtensionHelp } from "../help/ExtensionHelp"
import { AnnotationBar, InkIcon } from "../annotations/AnnotationBar"

// The public slot supplies the editor's theme and typography to the menu.
export function Toolbar({ session, sidebar, onLocale }: {
  session: Session; sidebar: boolean; onLocale(locale: Locale): void
}) {
  // This slot is inside Excalidraw's store. Its sibling overlays are not.
  const locale = localeFor(useI18n().langCode)
  useLayoutEffect(() => {
    onLocale(locale)
    session.markdown.locale(locales[locale])
  }, [locale, onLocale, session])
  return <>
    <div className="xee-focus" ref={session.toolbar} tabIndex={-1} />
    {!sidebar && <FloatingTools session={session} />}
    <AnnotationBar session={session} m={locales[locale]} />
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

function MarkdownIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.5" y="4.5" width="21" height="15" rx="2" />
    <path d="M5 15.5v-7l3.5 4.2L12 8.5v7M17.5 8.5v7M15 13l2.5 2.5L20 13" />
  </svg>
}

function ToolList({ registry, session, close }: {
  registry: readonly Extension[]
  session: Session | null
  close(): void
}) {
  const m = useCanvasMessages()
  return <div className="xee-choices">
    <MainMenu.Item icon={<MarkdownIcon />} disabled={!session} onSelect={() => {
      if (!session) return
      close()
      session.insert("markdown", m)
    }}>{m.markdown}</MainMenu.Item>
    {registry.map(item => <MainMenu.Item key={item.title} icon={item.icon} disabled={!session} onSelect={() => {
      if (!session) return
      close()
      session.insert(item, m)
    }}>
      {m[item.title]}
    </MainMenu.Item>)}
    <MainMenu.Item icon={<InkIcon name="annotate" />} disabled={!session} onSelect={() => {
      if (!session) return
      close()
      session.insert("annotate", m)
    }}>{m.annotate}</MainMenu.Item>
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

function PlacementPreview({ session }: { session: Session }) {
  const { placement } = session
  const draft = useSyncExternalStore(placement.subscribe, placement.read, placement.read)
  const drawing = useRef<HTMLDivElement>(null)
  const chart = draft?.chart
  useLayoutEffect(() => {
    if (!chart) return
    let cancelled = false
    const padding = 5
    const [x, y] = getCommonBounds(chart.members)
    const left = x - padding - chart.center.x + chart.width / 2
    const top = y - padding - chart.center.y + chart.height / 2
    // Transparent native rendering, with the same font, seed and coordinates
    // that will be used in the final group. Never add a draft to the scene.
    void exportToSvg({
      elements: chart.members, files: null, skipInliningFonts: true, exportPadding: padding,
      appState: { exportScale: 1, exportBackground: false, exportWithDarkMode: false },
    }).then((svg: SVGSVGElement) => {
      if (cancelled || !drawing.current) return
      Object.assign(svg.style, { position: "absolute", left: left + "px", top: top + "px" })
      drawing.current.replaceChildren(svg)
    }).catch(() => {
      // Keep the exact sizing frame if a preview cannot be exported.
      if (!cancelled) drawing.current?.replaceChildren()
    })
    return () => { cancelled = true }
  }, [chart])
  if (!draft) return null
  const amount = chart?.opacity ?? 0
  return <div className="xee-host xee-placement" aria-hidden="true" data-theme={draft.dark ? "dark" : "light"}>
    <div className="xee-ghost" data-testid={draft.title + "-ghost"} style={draft.box}>
      <div className="xee-sizing" style={{ opacity: 1 - amount }} />
      {chart && <div ref={drawing} className="xee-draft" style={{
        transform: "scale(" + draft.zoom + ")", opacity: amount,
      }} />}
    </div>
  </div>
}

export function Overlay({ session }: { session: Session }) {
  const { active } = useSyncExternalStore(session.subscribe, session.read, session.read)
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
  if (!visible) return <>{help}<PlacementPreview session={session} /></>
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
        api: session.api, revision: active.revision,
        menuOpen: !!state.openSidebar,
        focusCanvas, openSource: session.openSource,
        commit: (change, derived) => session.commit(active.revision, change, derived),
      })}
    </div>
  </div></>
}
