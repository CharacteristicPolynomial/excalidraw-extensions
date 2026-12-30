import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import type { Elements } from "../core/extensions"

export type Brush = "pen" | "highlighter"
export type Annotation = {
  kind: "annotation"
  schemaVersion: 1
  owner: string
  brush: Brush
}

export const brushes = {
  pen: { color: "#e03131", width: 2, opacity: 100 },
  highlighter: { color: "#ffda21", width: 7, opacity: 42 },
}

// This identifier only distinguishes pencils on this page. No account,
// device identifier or persistent browser storage is needed.
let pageId: string | undefined
export function localOwner() {
  return pageId ??= Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("")
}

export function annotationOwner(e: ExcalidrawElement) {
  if (e.type !== "freedraw" || e.isDeleted || e.locked || e.groupIds.length || e.boundElements?.length) return
  const data = e.customData?.excalidrawExtensions as Partial<Annotation> | undefined
  if (data?.kind === "annotation" && data.schemaVersion === 1 &&
      (data.brush === "pen" || data.brush === "highlighter") &&
      typeof data.owner === "string" && /^[a-f0-9]{32}$/.test(data.owner)) return data.owner
}

export function annotationIds(elements: Elements) {
  const lockedFrames = new Set(elements.filter(e => e.locked && (e.type === "frame" || e.type === "magicframe"))
    .map(e => e.id))
  const ids = new Map<string, string>()
  for (const element of elements) {
    if (element.frameId && lockedFrames.has(element.frameId)) continue
    const owner = annotationOwner(element)
    if (owner) ids.set(element.id, owner)
  }
  return ids
}

export function clearable(elements: Elements, owner?: string) {
  const ids = new Set<string>()
  for (const [id, author] of annotationIds(elements)) {
    if (!owner || owner === author) ids.add(id)
  }
  return ids
}
