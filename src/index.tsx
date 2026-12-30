import { MessagesContext, locales, type Locale } from "./i18n"
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types"
import type { ReactNode } from "react"
import { useLayoutEffect, useMemo, useState } from "react"
import { ExtensionSidebar, Overlay, Toolbar } from "./core/Controls"
import { createSession } from "./core/session"
import { MarkdownCaption } from "./markdown/MarkdownCaption"
import { Completion } from "./completion/Completion"
import { radar } from "./radar"
import { RadarSource } from "./radar/RadarSource"
import "./style.css"

const registry = [radar]

export interface ExtensionOptions {
  api: ExcalidrawImperativeAPI | null
  readOnly: boolean
  /** Render the extension tab inside Excalidraw's DefaultSidebar. */
  sidebar?: boolean
  /** Show local command suggestions in the Markdown editor. Defaults to true. */
  autocomplete?: boolean
}

export interface ExtensionUI {
  renderTopRightUI: NonNullable<ExcalidrawProps["renderTopRightUI"]>
  overlay: ReactNode
  /** Pass as an Excalidraw child when sidebar is enabled. */
  sidebar: ReactNode
}

export function useExcalidrawExtensions({ api, readOnly, sidebar = false, autocomplete = true }: ExtensionOptions): ExtensionUI {
  const [locale, setLocale] = useState<Locale>("en")
  const session = useMemo(() => api && !readOnly ? createSession(api, registry) : null, [api, readOnly])
  useLayoutEffect(() => {
    if (!session) return
    return session.connect()
  }, [session])
  useLayoutEffect(() => {
    if (sidebar && readOnly && api?.getAppState().openSidebar?.tab === "extensions") {
      api.toggleSidebar({ name: null })
    }
  }, [api, sidebar, readOnly])
  return useMemo(() => ({
    renderTopRightUI: () => session ? <Toolbar key={session.api.id} session={session} sidebar={sidebar} onLocale={setLocale} /> : null,
    overlay: api ? <MessagesContext.Provider value={locales[locale]}>
      {session && <Overlay key={"controls-" + api.id} session={session} />}
      {session && <RadarSource key={"source-" + api.id} controller={session.source} />}
      {session && <MarkdownCaption key={"caption-" + api.id} session={session} />}
      {session && autocomplete && <Completion key={"commands-" + api.id} session={session} />}
    </MessagesContext.Provider> : null,
    // The public replacement slot must be mounted before the first excalidrawAPI callback.
    sidebar: sidebar ? <ExtensionSidebar session={session} registry={registry} readOnly={readOnly} /> : null,
  }), [session, sidebar, readOnly, api, autocomplete, locale])
}
