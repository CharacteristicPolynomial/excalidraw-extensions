export type Point = { x: number; y: number }

export type RadarConfig = {
  dims: { name: string; value: number }[]
  color: string
  levels: number
  roughness: number
  fill: "hachure" | "solid" | "cross-hatch" | "none"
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
  color: "#6741d9",
  levels: 4,
  roughness: 1,
  fill: "hachure",
  showValues: true,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isInteger(value) && min <= value && value <= max
}

export function isRadarConfig(value: unknown): value is RadarConfig {
  if (!isRecord(value) || !Array.isArray(value.dims) || !integer(value.dims.length, 3, 12)) return false
  for (const dim of value.dims) {
    if (!isRecord(dim) || typeof dim.name !== "string" || !dim.name.trim() ||
        dim.name.length > 40 || /[\u0000-\u001f\u007f]/.test(dim.name) ||
        !integer(dim.value, 0, 100)) return false
  }
  return typeof value.color === "string" && /^#[a-f\d]{6}$/i.test(value.color) &&
    integer(value.levels, 1, 8) && integer(value.roughness, 0, 2) &&
    (value.fill === "hachure" || value.fill === "solid" ||
      value.fill === "cross-hatch" || value.fill === "none") &&
    typeof value.showValues === "boolean"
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
