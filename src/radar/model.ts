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

export const DEFAULT_CONFIG: RadarConfig = {
  dims: [
    { name: "准确率", value: 90 },
    { name: "时效性", value: 80 },
    { name: "鲁棒性", value: 65 },
    { name: "资源效率", value: 85 },
    { name: "覆盖度", value: 70 },
    { name: "预测能力", value: 55 },
  ],
  color: "#343a40",
  fillColor: "#a5d8ff",
  levels: 4,
  markers: true,
  roughness: 1,
  fill: "hachure",
  showValues: true,
}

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
export function parseDimensions(text: string): { dims: RadarConfig["dims"] } | { error: string; line?: number } {
  const dims: RadarConfig["dims"] = []
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const line = raw.trim()
    if (!line) continue
    const invalid = (error: string) => ({ line: i + 1, error })
    if (dims.length === MAX_DIMENSIONS) return invalid("最多 " + MAX_DIMENSIONS + " 个维度")
    let split = line.length
    while (split > 0 && !/\s/u.test(line[split - 1])) split--
    const name = line.slice(0, split).trimEnd()
    const value = line.slice(split)
    if (!name) return invalid("名称和数值间留空格")
    if (name.length > 40) return invalid("名称最多 40 个字符")
    if (/[\u0000-\u001f\u007f]/.test(name)) return invalid("只需名称和数值两列")
    if (!/^\d{1,3}$/.test(value) || Number(value) > 100) {
      return invalid("请输入 0–100 的整数")
    }
    dims.push({ name, value: Number(value) })
  }
  return dims.length < 3 ? { error: "至少需要 3 个维度" } : { dims }
}

export function axisEnd(center: Point, radius: number, index: number, count: number): Point {
  const angle = (2 * Math.PI * index) / count
  // Keep cardinal axes exactly horizontal or vertical for native resizing.
  const snap = (n: number) => Math.abs(n) < 1e-12 ? 0 : n
  return {
    x: center.x + radius * snap(Math.sin(angle)),
    y: center.y - radius * snap(Math.cos(angle)),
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
