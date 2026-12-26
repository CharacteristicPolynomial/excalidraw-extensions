import { convertToExcalidrawElements, FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw"
import type {
  ExcalidrawElement as Element, ExcalidrawLinearElement as Line, TextAlign,
} from "@excalidraw/excalidraw/element/types"
import { axisEnd, isRadarConfig, type Point, type RadarConfig } from "./model"

export type Radar = {
  groupId: string
  center: Point
  radius: number
  config: RadarConfig
  members: readonly Element[]
}

type Role =
  | { role: "axis" | "ring" | "label" | "value"; index: number }
  | { role: "polygon"; config: RadarConfig }

type Shape = {
  tag: Role
  strokeColor: string
} & ({
  type: "line"
  vertices: Point[]
  strokeWidth: number
} | {
  type: "text"
  anchor: Point
  text: string
  fontSize: number
  textAlign: TextAlign
})

const key = (tag: Role) => tag.role === "polygon" ? "polygon" : tag.role + tag.index
const metadata = (e: Element) => e.customData?.excalidrawExtensions

function layout(config: RadarConfig, center: Point, radius: number): Shape[] {
  const { dims, levels, showValues, color } = config
  const shapes: Shape[] = []
  const vertex = (i: number, ratio = 1) => axisEnd(center, radius * ratio, i, dims.length)
  const ends = dims.map((_, i) => vertex(i))
  const scale = radius / 164

  for (let index = 0; index < levels; index++) {
    const outer = index + 1 === levels
    const ring = dims.map((_, i) => vertex(i, (index + 1) / levels))
    shapes.push({
      type: "line", tag: { role: "ring", index }, vertices: [...ring, ring[0]],
      strokeColor: outer ? "#343a40" : "#ced4da", strokeWidth: outer ? 1.8 : 1,
    })
  }
  ends.forEach((end, index) => {
    shapes.push({
      type: "line", tag: { role: "axis", index }, vertices: [center, end],
      strokeColor: "#c1c7d0", strokeWidth: 1,
    })
  })
  const polygon = dims.map((dim, i) => vertex(i, dim.value / 100))
  shapes.push({
    type: "line", tag: { role: "polygon", config }, vertices: [...polygon, polygon[0]],
    strokeColor: color, strokeWidth: 2,
  })

  ends.forEach((end, index) => {
    // Long names grow away from the chart. Reserve a second row for numbers.
    const side = Math.sign(end.x - center.x)
    const textAlign = side === 0 ? "center" : side > 0 ? "left" : "right"
    const x = end.x + side * 15 * scale
    const gap = side === 0 ? (showValues ? 44 : 32) : 16
    const y = end.y + (end.y - center.y) * gap / 164
    shapes.push({
      type: "text", tag: { role: "label", index }, text: dims[index].name, textAlign,
      anchor: { x, y: showValues ? y - 12 * scale : y }, fontSize: 18 * scale,
      strokeColor: "#212529",
    })
    if (showValues) {
      shapes.push({
        type: "text", tag: { role: "value", index }, text: String(dims[index].value), textAlign,
        anchor: { x, y: y + 12 * scale }, fontSize: 16 * scale, strokeColor: color,
      })
    }
  })
  return shapes
}

function fill(config: RadarConfig) {
  return config.fill === "none"
    ? { backgroundColor: "transparent", fillStyle: "hachure" as const }
    : { backgroundColor: config.color, fillStyle: config.fill }
}

function size(vertices: Point[]) {
  const xs = vertices.map(p => p.x)
  const ys = vertices.map(p => p.y)
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}

function materialize(shapes: Shape[], config: RadarConfig, groupId: string): Element[] {
  const native = convertToExcalidrawElements(shapes.map(shape => {
    const shared = {
      groupIds: [groupId],
      strokeColor: shape.strokeColor,
      roughness: config.roughness,
      customData: { excalidrawExtensions: { kind: "radar", schemaVersion: 1, ...shape.tag } },
    }
    if (shape.type === "text") {
      return {
        ...shared, type: shape.type, ...shape.anchor, text: shape.text, textAlign: shape.textAlign,
        fontSize: shape.fontSize, verticalAlign: "middle" as const, fontFamily: FONT_FAMILY.Excalifont,
      }
    }
    const { x, y } = shape.vertices[0]
    return {
      ...shared, type: shape.type, x, y, ...size(shape.vertices), strokeWidth: shape.strokeWidth, roundness: null,
      points: shape.vertices.map(p => [p.x - x, p.y - y]) as Line["points"],
      ...(shape.tag.role === "polygon" ? fill(config) : {}),
    }
  }))
  // Standalone conversion starts at a0. Let Excalidraw assign scene-local indices.
  return native.map(e => ({ ...e, index: null }))
}

export function createRadar(config: RadarConfig, center: Point, radius: number, groupId: string): Element[] {
  if (!isRadarConfig(config) || !Number.isFinite(radius) || radius <= 0 || !groupId ||
      !Number.isFinite(center.x) || !Number.isFinite(center.y)) throw new Error("Invalid radar")
  return materialize(layout(config, center, radius), config, groupId)
}

function matches(e: Element, shape: Shape, config: RadarConfig, radius: number): boolean {
  const epsilon = Math.max(0.0001, radius * 0.00001)
  if (e.strokeColor !== shape.strokeColor || !Number.isFinite(e.x) || !Number.isFinite(e.y) ||
      !Number.isFinite(e.width) || !Number.isFinite(e.height)) {
    return false
  }
  if (shape.type === "text") {
    if (e.type !== "text" || e.text !== shape.text || e.originalText !== shape.text ||
        e.textAlign !== shape.textAlign || e.fontFamily !== FONT_FAMILY.Excalifont ||
        e.containerId || !e.autoResize || e.width <= 0 || e.height <= 0 ||
        !Number.isFinite(e.fontSize)) return false
    const x = e.x + e.width * (e.textAlign === "center" ? 0.5 : e.textAlign === "right" ? 1 : 0)
    // Native font loading can remeasure glyph widths after the scene is restored.
    return Math.abs(e.fontSize - shape.fontSize) <= 0.01 &&
      Math.abs(x - shape.anchor.x) <= Math.max(1, shape.fontSize * 0.5) &&
      Math.abs(e.y + e.height / 2 - shape.anchor.y) <= Math.max(1, shape.fontSize * 0.1)
  }
  if (e.type !== "line" || e.roughness !== config.roughness || e.roundness ||
      !Array.isArray(e.points) || e.points.length !== shape.vertices.length) return false
  const bounds = size(shape.vertices)
  if (Math.abs(e.width - bounds.width) > epsilon || Math.abs(e.height - bounds.height) > epsilon) return false
  if (shape.tag.role === "polygon") {
    const style = fill(config)
    if (e.backgroundColor !== style.backgroundColor || e.fillStyle !== style.fillStyle) return false
  }
  return shape.vertices.every((p, i) => {
    const local = e.points[i]
    return Array.isArray(local) && Number.isFinite(local[0]) && Number.isFinite(local[1]) &&
      Math.abs(e.x + local[0] - p.x) <= epsilon && Math.abs(e.y + local[1] - p.y) <= epsilon
  })
}

export function recognizeRadar(elements: readonly Element[], groupId: string): Radar | null {
  if (!groupId) return null
  const members = elements.filter(e => !e.isDeleted && e.groupIds.includes(groupId))
  const parts = new Map<string, Element>()
  for (const e of members) {
    const tag = metadata(e)
    if (e.groupIds.length !== 1 || e.locked || e.angle !== 0 ||
        tag?.kind !== "radar" || tag.schemaVersion !== 1) return null
    if (tag.role !== "polygon" && ("config" in tag || !Number.isInteger(tag.index) ||
        !["axis", "ring", "label", "value"].includes(tag.role))) return null
    if (parts.has(key(tag))) return null
    parts.set(key(tag), e)
  }
  const polygon = parts.get("polygon")
  const config: unknown = polygon && metadata(polygon).config
  const axis = parts.get("axis0")
  if (!isRadarConfig(config) || axis?.type !== "line" || !Array.isArray(axis.points)) return null
  // The first axis starts at the live center and points straight up. The other
  // vertices must all agree with that same translation and uniform scale.
  const center = { x: axis.x, y: axis.y }
  const dy = axis.points[1]?.[1]
  if (!Number.isFinite(dy) || dy >= 0 || !Number.isFinite(axis.x) || !Number.isFinite(axis.y)) return null
  const radius = -dy
  const shapes = layout(config, center, radius)
  if (parts.size !== shapes.length) return null
  for (const shape of shapes) {
    const member = parts.get(key(shape.tag))
    if (!member || !matches(member, shape, config, radius)) return null
  }
  return { groupId, config, center, radius, members }
}

function replace(previous: Element, next: Element): Element {
  const common = {
    x: next.x, y: next.y, width: next.width, height: next.height,
    strokeColor: next.strokeColor, roughness: next.roughness,
    customData: { ...previous.customData, ...next.customData },
  }
  if (previous.type === "line" && next.type === "line") {
    return newElementWith(previous, {
      ...common, points: next.points, strokeWidth: next.strokeWidth,
      backgroundColor: next.backgroundColor, fillStyle: next.fillStyle,
    })
  }
  if (previous.type === "text" && next.type === "text") {
    return newElementWith(previous, {
      ...common, text: next.text, originalText: next.originalText,
      textAlign: next.textAlign, fontSize: next.fontSize,
    })
  }
  throw new Error("Mismatched radar role")
}

export function updateRadar(elements: readonly Element[], radar: Radar, config: RadarConfig): Element[] {
  if (!isRadarConfig(config)) throw new Error("Invalid radar configuration")
  const shapes = layout(config, radar.center, radar.radius)
  const existing = new Map(radar.members.map(e => [key(metadata(e)), e]))
  const changed = shapes.filter(shape => {
    const old = existing.get(key(shape.tag))
    if (!old || !matches(old, shape, config, radar.radius)) return true
    return shape.tag.role === "polygon" && JSON.stringify(config) !== JSON.stringify(radar.config)
  })
  const replacements = new Map(materialize(changed, config, radar.groupId).map(e => [key(metadata(e)), e]))
  const wanted = new Set(shapes.map(s => key(s.tag)))

  // Insert new roles next to a surviving neighbor. Never reorder survivors or
  // rebuild the scene from the snapshot taken at the beginning of a gesture.
  const insertAfter = new Map<string, Element[]>()
  let anchor = ""
  for (const shape of shapes) {
    const role = key(shape.tag)
    const previous = existing.get(role)
    if (previous) anchor = previous.id
    else {
      const additions = insertAfter.get(anchor) ?? []
      additions.push(replacements.get(role)!)
      insertAfter.set(anchor, additions)
    }
  }
  const result: Element[] = []
  for (const e of elements) {
    if (e.isDeleted || !e.groupIds.includes(radar.groupId)) {
      result.push(e)
      continue
    }
    const role = key(metadata(e))
    const next = replacements.get(role)
    if (!wanted.has(role)) result.push(newElementWith(e, { isDeleted: true }))
    else result.push(next ? replace(e, next) : e)
    const additions = insertAfter.get(e.id)
    if (additions) result.push(...additions)
  }
  return result
}
