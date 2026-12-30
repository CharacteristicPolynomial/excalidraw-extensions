import { format } from "../i18n"
import type { Messages } from "../i18n/locales/en"

export type Point = { x: number; y: number }

export const MAX_DIMENSIONS = 12

export type RadarConfig = {
  dims: { name: string; value: number }[]
  color: string
  fillColor?: string
  levels: number
  grid?: "circle"
  markers?: boolean
  roughness: number
  fill: "hachure" | "solid" | "cross-hatch" | "zigzag" | "none"
  showValues: boolean
}

const DEFAULT_VALUES = [90, 80, 65, 85, 70, 55] as const

export const defaultConfig = (m: Messages): RadarConfig => ({
  dims: DEFAULT_VALUES.map((value, i) => ({
    name: format(m.dimension, i + 1), value,
  })),
  color: "#343a40",
  fillColor: "#a5d8ff",
  levels: 4,
  markers: true,
  roughness: 1,
  fill: "hachure",
  showValues: true,
})

// Pair the four pale 0.18.1 background swatches with legible ink. For a
// custom pale swatch, bring down the lightness while keeping its hue.
const accents: Record<string, string> = {
  "#ffc9c9": "#e03131", "#b2f2bb": "#2f9e44", "#a5d8ff": "#1971c2", "#ffec99": "#e67700",
}

export function dataColor(config: RadarConfig) {
  if (!config.markers || config.fill === "none" || !config.fillColor) return config.color
  const color = config.fillColor.toLowerCase()
  if (accents[color]) return accents[color]
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
  const low = Math.min(...rgb), high = Math.max(...rgb)
  if (low + high <= 270) return color
  const scale = 100 / Math.max(1, 255 - (low + high) / 2)
  return "#" + rgb.map(v => Math.round(100 + (v - (low + high) / 2) * scale).toString(16).padStart(2, "0")).join("")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isInteger(value) && min <= value && value <= max
}

export function isRadarConfig(value: unknown): value is RadarConfig {
  if (!isRecord(value) || !Array.isArray(value.dims) || !integer(value.dims.length, 3, MAX_DIMENSIONS)) return false
  for (const dim of value.dims) {
    if (!isRecord(dim) || typeof dim.name !== "string" || !dim.name.trim() ||
        dim.name.length > 40 || /[\u0000-\u001f\u007f]/.test(dim.name) ||
        !integer(dim.value, 0, 100)) return false
  }
  return typeof value.color === "string" && /^#[a-f\d]{6}$/i.test(value.color) &&
    value.rounded === undefined && (value.grid === undefined || value.grid === "circle") &&
    (value.markers === undefined || typeof value.markers === "boolean") &&
    (value.fillColor === undefined || (typeof value.fillColor === "string" && /^#[a-f\d]{6}$/i.test(value.fillColor))) &&
    integer(value.levels, 1, 8) && integer(value.roughness, 0, 2) &&
    (value.fill === "hachure" || value.fill === "solid" ||
      value.fill === "cross-hatch" || value.fill === "zigzag" || value.fill === "none") &&
    typeof value.showValues === "boolean"
}

export function formatDimensions(dims: RadarConfig["dims"]) {
  return dims.map(d => d.name + " " + d.value).join("\n")
}

// Read the last token as the value. Names can contain spaces and digits.
// A tab between cells works directly when pasting two spreadsheet columns.
export function parseDimensions(text: string): { dims: RadarConfig["dims"] } | { error: keyof Messages; line?: number } {
  const dims: RadarConfig["dims"] = []
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const line = raw.trim()
    if (!line) continue
    const invalid = (error: keyof Messages) => ({ line: i + 1, error })
    if (dims.length === MAX_DIMENSIONS) return invalid("tooMany")
    let split = line.length
    while (split > 0 && !/\s/u.test(line[split - 1])) split--
    const name = line.slice(0, split).trimEnd()
    const value = line.slice(split)
    if (!name) return invalid("space")
    if (name.length > 40) return invalid("longName")
    if (/[\u0000-\u001f\u007f]/.test(name)) return invalid("columns")
    if (!/^\d{1,3}$/.test(value) || Number(value) > 100) {
      return invalid("integer")
    }
    dims.push({ name, value: Number(value) })
  }
  return dims.length < 3 ? { error: "tooFew" } : { dims }
}

export function axisEnd(center: Point, radii: Point | number, index: number, count: number, ratio = 1): Point {
  const { x, y } = typeof radii === "number" ? { x: radii, y: radii } : radii
  const angle = (2 * Math.PI * index) / count
  // Keep cardinal axes exactly horizontal or vertical for native resizing.
  const snap = (n: number) => Math.abs(n) < 1e-12 ? 0 : n
  return {
    x: center.x + x * ratio * snap(Math.sin(angle)),
    y: center.y - y * ratio * snap(Math.cos(angle)),
  }
}

export function projectValue(center: Point, end: Point, p: Point): number {
  const ux = end.x - center.x
  const uy = end.y - center.y
  const lengthSquared = ux * ux + uy * uy
  if (lengthSquared === 0) return 0
  const t = ((p.x - center.x) * ux + (p.y - center.y) * uy) / lengthSquared
  return Math.round(100 * Math.max(0, Math.min(t, 1)))
}
