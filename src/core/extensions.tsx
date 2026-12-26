import type { ComponentType, ReactNode } from "react"
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

export type Elements = readonly ExcalidrawElement[]
export type Group = { groupId: string; members: Elements }
export type EditContext = {
  api: ExcalidrawImperativeAPI
  panel: boolean
  closePanel(): void
  commit(change: (current: Elements) => Elements): void
}

export type Extension = {
  title: string
  icon: ReactNode
  create: (center: { x: number; y: number }, state: AppState, groupId: string) => Elements
  match: (scene: Elements, groupId: string) => (Group & {
    render: (context: EditContext) => ReactNode
  }) | null
}

// Keep each component's model private, including in a heterogeneous registry.
export function defineExtension<T extends Group>(spec: Pick<Extension, "title" | "icon" | "create"> & {
  recognize(scene: Elements, groupId: string): T | null
  Editor: ComponentType<EditContext & { instance: T }>
}): Extension {
  const { Editor } = spec
  return {
    title: spec.title, icon: spec.icon, create: spec.create,
    match(scene, groupId) {
      const instance = spec.recognize(scene, groupId)
      return instance && {
        groupId, members: instance.members,
        render: props => <Editor {...props} instance={instance} />,
      }
    },
  }
}
