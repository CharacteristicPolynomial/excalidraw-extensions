import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types"
import type { ReactNode } from "react"
import { useLayoutEffect, useMemo } from "react"
import { Overlay, Toolbar } from "./core/Controls"
import { createSession } from "./core/session"
import { radar } from "./radar"

const registry = [radar]

export interface ExtensionOptions {
  api: ExcalidrawImperativeAPI | null
  readOnly: boolean
}

export interface ExtensionUI {
  renderTopRightUI: NonNullable<ExcalidrawProps["renderTopRightUI"]>
  overlay: ReactNode
}

export function useExcalidrawExtensions({ api, readOnly }: ExtensionOptions): ExtensionUI {
  const session = useMemo(() => api && !readOnly ? createSession(api, registry) : null, [api, readOnly])
  useLayoutEffect(() => session?.connect(), [session])
  return useMemo(() => ({
    renderTopRightUI: () => session ? <Toolbar key={session.api.id} session={session} /> : null,
    overlay: session ? <Overlay key={session.api.id} session={session} /> : null,
  }), [session])
}
