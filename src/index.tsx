import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types"
import type { ReactNode } from "react"
import { useLayoutEffect, useMemo } from "react"
import { ExtensionSidebar, Overlay, Toolbar } from "./core/Controls"
import { createSession } from "./core/session"
import { radar } from "./radar"

const registry = [radar]

export interface ExtensionOptions {
  api: ExcalidrawImperativeAPI | null
  readOnly: boolean
  /** Render the extension tab inside Excalidraw's DefaultSidebar. */
  sidebar?: boolean
}

export interface ExtensionUI {
  renderTopRightUI: NonNullable<ExcalidrawProps["renderTopRightUI"]>
  overlay: ReactNode
  /** Pass as an Excalidraw child when sidebar is enabled. */
  sidebar: ReactNode
}

export function useExcalidrawExtensions({ api, readOnly, sidebar = false }: ExtensionOptions): ExtensionUI {
  const session = useMemo(() => api && !readOnly ? createSession(api, registry) : null, [api, readOnly])
  useLayoutEffect(() => {
    if (!session) return
    // Load the engine's numeric glyphs before the first chart is measured.
    // The browser still uses its font fallback if a consumer is offline.
    void document.fonts?.load("20px Excalifont", "0123456789").catch(() => {})
    return session.connect()
  }, [session])
  useLayoutEffect(() => {
    if (sidebar && readOnly && api?.getAppState().openSidebar?.tab === "extensions") {
      api.toggleSidebar({ name: null })
    }
  }, [api, sidebar, readOnly])
  return useMemo(() => ({
    renderTopRightUI: () => session ? <Toolbar key={session.api.id} session={session} sidebar={sidebar} /> : null,
    overlay: session ? <Overlay key={session.api.id} session={session} /> : null,
    // The public replacement slot must be mounted before the first excalidrawAPI callback.
    sidebar: sidebar ? <ExtensionSidebar session={session} registry={registry} readOnly={readOnly} /> : null,
  }), [session, sidebar, readOnly])
}
