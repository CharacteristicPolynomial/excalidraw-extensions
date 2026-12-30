export type MarkdownOptions = {
  fontSize: number
  color: string
  /** Stored for scene v1 compatibility. Older previews may contain false. */
  hand: boolean
  /** Line-wrapping limit in scene units. Zero fits the content. */
  maxWidth: number
}

export const sourceLimit = 8192
export const color = /^#(?:[\da-f]{3}|[\da-f]{6})$/i

export function validOptions(o?: MarkdownOptions) {
  return o && typeof o.hand === "boolean" && typeof o.color === "string" && color.test(o.color) &&
    Number.isFinite(o.fontSize) && o.fontSize >= 8 && o.fontSize <= 96 &&
    (o.maxWidth === 0 || (Number.isFinite(o.maxWidth) && o.maxWidth >= 60 && o.maxWidth <= 4096))
}
