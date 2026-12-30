import type { Messages } from "../i18n/locales/en"
import type { ComponentType, ReactElement, ReactNode } from "react"
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

export type Elements = readonly ExcalidrawElement[]
export type Group = { groupId: string; members: Elements }
export type EditContext = {
  api: ExcalidrawImperativeAPI
  revision: string
  menuOpen: boolean
  focusCanvas(): void
  openSource(): void
  commit(change: (current: Elements) => Elements, derived?: boolean): void
}

export type Size = { width: number; height: number }
export type Extension = {
  title: keyof Messages
  icon: ReactElement
  create: (center: { x: number; y: number }, state: AppState, groupId: string, messages: Messages, size: Size) => Elements
  pick?: (scene: Elements, point: { x: number; y: number }) => Group | null
  match: (scene: Elements, groupId: string, fontChange: boolean, cornersChanged: boolean) => (Group & {
    render: (context: EditContext) => ReactNode
  }) | null
}

// Keep each component's model private, including in a heterogeneous registry.
export function defineExtension<T extends Group>(spec: Omit<Extension, "match"> & {
  recognize(scene: Elements, groupId: string, fontChange: boolean, cornersChanged: boolean): T | null
  Editor: ComponentType<EditContext & { instance: T }>
}): Extension {
  const { Editor } = spec
  return {
    title: spec.title, icon: spec.icon, create: spec.create, pick: spec.pick,
    match(scene, groupId, fontChange, cornersChanged) {
      const instance = spec.recognize(scene, groupId, fontChange, cornersChanged)
      return instance && {
        groupId, members: instance.members,
        render: props => <Editor {...props} instance={instance} />,
      }
    },
  }
}
