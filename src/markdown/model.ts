import { convertToExcalidrawElements, FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw"
import type { ExcalidrawElement, ExcalidrawImageElement as Image, ExcalidrawTextElement as Text,
  FileId } from "@excalidraw/excalidraw/element/types"
import type { BinaryFileData } from "@excalidraw/excalidraw/types"
import { color, sourceLimit, validOptions, type MarkdownOptions } from "./options"

export type Appearance = MarkdownOptions & { sx: number; sy: number }
export type Document = {
  kind: "markdown"
  schemaVersion: 1
  source: string
  options: MarkdownOptions
  width: number
  height: number
}
const size = (n: number) => Number.isFinite(n) && n > 0 && n <= 8192
function editable(e: ExcalidrawElement) {
  return !e.locked && !e.isDeleted && !e.groupIds.length && !e.boundElements?.length && !e.angle
}

export function documentOf(e?: ExcalidrawElement) {
  if (e?.type !== "image" || !editable(e) || e.crop || e.scale[0] !== 1 || e.scale[1] !== 1) return
  const data = e.customData?.excalidrawExtensions as Document | undefined
  if (data?.kind !== "markdown" || data.schemaVersion !== 1 ||
      typeof data.source !== "string" || !data.source.trim() || data.source.length > sourceLimit ||
      !validOptions(data.options) || !size(data.width) || !size(data.height)) return
  return { image: e, data, style: { ...data.options, hand: true, sx: e.width / data.width, sy: e.height / data.height } }
}

export function standalone(e?: ExcalidrawElement): e is Text {
  return e?.type === "text" && !e.containerId && editable(e)
}

// In a saved, unfinished edit the native text itself is authoritative.
export function draftStyle(e: Text): Appearance | undefined {
  const data = e.customData?.excalidrawExtensions
  if (data?.kind === "markdown" && data.schemaVersion === 1 && data.role === "source" &&
    validOptions(data.style) && size(data.style.sx) && size(data.style.sy)) return { ...data.style, hand: true }
}

export function defaultStyle(e: Text): Appearance {
  return {
    hand: true, sx: 1, sy: 1, color: color.test(e.strokeColor) ? e.strokeColor : "#1e1e1e",
    maxWidth: e.autoResize ? Math.min(4096, 32 * Math.max(8, e.fontSize)) : Math.max(60, Math.min(4096, e.width)),
    fontSize: Math.max(8, Math.min(96, e.fontSize)),
  }
}

function draft(style: Appearance) {
  return { kind: "markdown", schemaVersion: 1, role: "source", style }
}
export function markText(e: Text, style: Appearance) {
  return newElementWith(e, { customData: { ...e.customData, excalidrawExtensions: draft(style) } })
}

export function editImage(image: Image, data: Document, style: Appearance): Text {
  const { fileId, status, scale, crop, ...common } = image
  const fontSize = Math.max(8, Math.min(96, style.fontSize * style.sx))
  // Let the native editor wrap long TeX lines without inserting newlines in originalText.
  const width = Math.max(image.width, 16 * fontSize)
  const text = convertToExcalidrawElements([{
    type: "text", x: image.x, y: image.y, text: data.source, fontSize, fontFamily: FONT_FAMILY.Excalifont,
    autoResize: false, width,
  }])[0] as Text
  // Undo can leave removed fields set to undefined. Explicitly restore the
  // native text fields after copying shared image properties.
  return newElementWith({ ...common, type: "text", text: text.text, originalText: data.source,
    fontFamily: text.fontFamily, fontSize, textAlign: text.textAlign, verticalAlign: text.verticalAlign,
    autoResize: false, containerId: null, lineHeight: text.lineHeight, width, height: text.height,
    strokeColor: style.color, customData: { ...image.customData, excalidrawExtensions: draft(style) } } satisfies Text, {}, true)
}

export function svgFile(svg: string): BinaryFileData {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, "0")).join("") as FileId
  const bytes = new TextEncoder().encode(svg)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { id, mimeType: "image/svg+xml", created: Date.now(),
    dataURL: ("data:image/svg+xml;base64," + btoa(binary)) as BinaryFileData["dataURL"] }
}

export function makeImage(e: Text, source: string, style: Appearance,
  { width, height }: { width: number; height: number }, fileId: FileId): Image {
  const { sx, sy, ...options } = style
  const data: Document = { kind: "markdown", schemaVersion: 1, source, options, width, height }
  function base({ text, originalText, lineHeight, fontSize, fontFamily, textAlign, verticalAlign,
    containerId, autoResize, ...common }: Text) { return common }
  const next: Image = {
    ...base(e), type: "image", fileId, status: "saved", scale: [1, 1], crop: null,
    width: width * sx, height: height * sy, strokeColor: "transparent", backgroundColor: "transparent",
    customData: { ...e.customData, excalidrawExtensions: data },
  }
  return newElementWith(next, {}, true)
}
