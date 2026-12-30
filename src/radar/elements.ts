import { convertToExcalidrawElements, FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw"
import type {
  ExcalidrawElement as Element, ExcalidrawLinearElement as Line, TextAlign, ExcalidrawTextElement as Text,
} from "@excalidraw/excalidraw/element/types"
import { axisEnd, dataColor, isRadarConfig, type Point, type RadarConfig } from "./model"

export type Radar = {
  groupId: string
  center: Point
  radii: Point
  config: RadarConfig
  members: readonly Element[]
}

type Role =
  | { role: "axis" | "ring" | "label" | "value" | "marker"; index: number }
  | { role: "polygon"; config: RadarConfig }

type Shape = {
  tag: Role
} & ({
  type: "ellipse"
  center: Point
  radii: Point
  strokeWidth: number
} | {
  type: "line"
  vertices: Point[]
  strokeWidth: number
} | {
  type: "text"
  anchor: Point
  text: string
  fontSize: number
  fontFamily: Text["fontFamily"]
  textAlign: TextAlign
  bounds?: { width: number; height: number }
  pairWidth: number
})

const key = (tag: Role) => tag.role === "polygon" ? "polygon" : tag.role + tag.index
const metadata = (e: Element) => e.customData?.excalidrawExtensions

const REFERENCE_RADIUS = 164

function guideOpacity(tag: Role, levels: number, opacity: number) {
  return tag.role === "axis" || (tag.role === "ring" && tag.index < levels - 1)
    ? Math.round(opacity * 0.24) : opacity
}

// Excalifont digit advances in thousandths of an em, measured at 0.18.1.
// A cold browser otherwise measures all digits with the same fallback width.
// Do not request a font just to measure the initial chart.
const advances = [664, 427, 700, 608, 585, 618, 640, 558, 636, 629]
function coldDigitWidth(text: string, family: Text["fontFamily"], size: number) {
  if (family !== FONT_FAMILY.Excalifont || !/^\d{1,3}$/.test(text) ||
      typeof document === "undefined" || document.fonts?.check("20px Excalifont", text)) return
  return [...text].reduce((sum, c) => sum + advances[Number(c)], 0) * size / 1000
}

function layout(config: RadarConfig, center: Point, radii: Point,
  parts = new Map<string, Element>(), reading = false): Shape[] {
  const { dims, levels, showValues } = config
  const shapes: Shape[] = []
  const vertex = (i: number, ratio = 1) => axisEnd(center, radii, i, dims.length, ratio)
  const ends = dims.map((_, i) => vertex(i))
  const scale = Math.min(radii.x, radii.y) / REFERENCE_RADIUS
  function textPart(id: string) {
    const e = parts.get(id)
    return e?.type === "text" ? e : undefined
  }
  // Old drawings stacked values below labels. Their y separation scales with
  // the chart, independently of font size changes made in the native inspector.
  const label = textPart("label0")
  const value = textPart("value0")
  const stacked = label && (value ? value.y - label.y > 12 * scale :
    Math.abs(label.fontSize - 18 * scale) < 0.01)
  const uniformAlign = label && [...parts.values()].every(e =>
    e.type !== "text" || e.textAlign === label.textAlign) ? label.textAlign : undefined
  function metrics(id: string, text: string, base: Text | undefined, size: number) {
    const current = textPart(id)
    const ref = current ?? base
    const fontFamily = ref?.fontFamily ?? FONT_FAMILY.Excalifont
    // Native M is independent of placement geometry. New rows inherit the inspector style.
    const fontSize = ref?.fontSize ?? size
    const lineHeight = ref?.lineHeight ?? 1.25
    const unchanged = current?.text === text
    if (reading || unchanged) {
      return { fontFamily, fontSize, width: current?.width ?? 0, height: current?.height ?? 0, bounds: current }
    }
    const coldWidth = coldDigitWidth(text, fontFamily, fontSize)
    const width = coldWidth ??
      convertToExcalidrawElements([{ type: "text", text, x: 0, y: 0, fontFamily, fontSize }])[0].width
    const height = fontSize * lineHeight
    return { fontSize, fontFamily, width, height, bounds: (coldWidth ? { width, height } : undefined) }
  }

  for (let index = 0; index < levels; index++) {
    const outer = index + 1 === levels
    const ratio = (index + 1) / levels
    const style = {
      tag: { role: "ring" as const, index },
      strokeWidth: outer ? 1.8 : 1,
    }
    if (config.grid === "circle") {
      shapes.push({ ...style, type: "ellipse", center, radii: { x: radii.x * ratio, y: radii.y * ratio } })
    } else {
      const ring = dims.map((_, i) => vertex(i, ratio))
      shapes.push({ ...style, type: "line", vertices: [...ring, ring[0]] })
    }
  }
  ends.forEach((end, index) => {
    shapes.push({
      type: "line", tag: { role: "axis", index }, vertices: [center, end],
      strokeWidth: 1,
    })
  })
  const polygon = dims.map((dim, i) => vertex(i, dim.value / 100))
  shapes.push({
    type: "line", tag: { role: "polygon", config }, vertices: [...polygon, polygon[0]],
    strokeWidth: 2,
  })
  if (config.markers) polygon.forEach((point, index) => {
    shapes.push({
      type: "ellipse", tag: { role: "marker", index }, center: point,
      radii: { x: 4.6 * scale, y: 4.6 * scale }, strokeWidth: 1,
    })
  })

  // Start with the labels closest to the horizontal axis and work outwards.
  // Reserve space only where two rows actually overlap horizontally.
  const occupied: { left: number; right: number; direction: number; extent: number }[] = []
  const labels = ends.map((end, index) => {
    const side = Math.sign(end.x - center.x)
    const align: TextAlign = side === 0 ? "center" : side > 0 ? "left" : "right"
    const name = dims[index].name
    const number = String(dims[index].value)
    const a = metrics("label" + index, name, label, stacked ? 18 : 20)
    const b = metrics("value" + index, number, value ?? (stacked ? undefined : label), stacked ? 16 : 20)
    const margin = stacked ? 15 * scale : Math.max(10 * scale, a.fontSize * .35)
    const x = end.x + side * margin
    const lineHeight = Math.max(a.height, showValues ? b.height : 0)
    const verticalGap = stacked ? (showValues ? 44 : 32) * scale : 9 * scale + lineHeight / 2
    const offset = side === 0 ? verticalGap : (stacked ? 16 : 11) * scale
    const direction = Math.sign(end.y - center.y)
    let distance = Math.abs(end.y - center.y) * (1 + offset / radii.y)
    const inline = !stacked && showValues
    const gap = Math.max(7 * scale, a.fontSize / 4)
    const pairWidth = inline ? a.width + gap + b.width : a.width
    const left = side > 0 ? x : side < 0 ? x - pairWidth : x - pairWidth / 2
    if (side && direction && !stacked) {
      // At the nearest edge of the row, clear the entire outer ellipse.
      // A fixed radial gap alone clips the sloped sides of a wide chart.
      const u = (Math.abs(x - center.x) - margin * .3) / radii.x
      const edge = radii.y * Math.sqrt(Math.max(0, 1 - u * u))
      distance = Math.max(distance, edge + lineHeight / 2)
    }
    return { index, align, name, number, a, b, x, side, inline, gap, pairWidth, left,
      direction, distance, lineHeight }
  })
  if (!stacked) {
    for (const row of [...labels].sort((a, b) => a.distance - b.distance)) {
      const { left, pairWidth, direction, lineHeight } = row
      const right = left + pairWidth
      for (const other of occupied) {
        if (other.direction && other.direction !== direction) continue
        if (right > other.left && left < other.right) {
          row.distance = Math.max(row.distance, other.extent + lineHeight / 2)
        }
      }
      occupied.push({ left, right, direction, extent: row.distance + lineHeight / 2 })
    }
  }
  for (const row of labels) {
    const { index, align, name, number, a, b, x, side, inline, gap, pairWidth, left } = row
    const y = center.y + row.direction * row.distance
    const anchorX = (leftEdge: number, width: number, align: TextAlign) =>
      leftEdge + width * (align === "center" ? 0.5 : align === "right" ? 1 : 0)
    function addText(role: "label" | "value", text: string, m: typeof a, dx: number, dy: number) {
      const textAlign = uniformAlign ?? (inline ? role === "label" ? "right" : "left" : align)
      const x0 = inline ? left + dx : x - (side > 0 ? 0 : side < 0 ? m.width : m.width / 2)
      shapes.push({
        type: "text", tag: { role, index }, text, textAlign, fontFamily: m.fontFamily, fontSize: m.fontSize, pairWidth,
        anchor: { x: anchorX(x0, m.width, textAlign), y: y + dy }, bounds: m.bounds,
      })
    }
    addText("label", name, a, 0, stacked && showValues ? -12 * scale : 0)
    if (showValues) addText("value", number, b, a.width + gap, stacked ? 12 * scale : 0)
  }
  return shapes
}

function fill(config: RadarConfig) {
  if (config.fill === "none") return { backgroundColor: "transparent", fillStyle: "hachure" as const }
  const color = config.fillColor ?? config.color
  const tint = config.markers && color.toLowerCase() === dataColor(config).toLowerCase()
  return { backgroundColor: tint ? color + "7a" : color, fillStyle: config.fill }
}

function stroke(tag: Role, frame: string, ink: string) {
  return tag.role === "polygon" || tag.role === "marker" || tag.role === "value" ? ink : frame
}

function markerStyle(color: string) {
  return { backgroundColor: color, fillStyle: "solid" as const, strokeWidth: 1,
    strokeStyle: "solid" as const }
}

function size(vertices: Point[]) {
  const xs = vertices.map(p => p.x)
  const ys = vertices.map(p => p.y)
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}

function materialize(shapes: Shape[], config: RadarConfig, groupId: string): Element[] {
  const ink = dataColor(config)
  const native = convertToExcalidrawElements(shapes.map(shape => {
    const shared = {
      groupIds: [groupId],
      strokeColor: stroke(shape.tag, config.color, ink),
      opacity: guideOpacity(shape.tag, config.levels, 100),
      roughness: config.roughness,
      customData: { excalidrawExtensions: { kind: "radar", schemaVersion: 1, ...shape.tag } },
    }
    if (shape.type === "text") {
      return {
        ...shared, type: shape.type, ...shape.anchor, text: shape.text, textAlign: shape.textAlign,
        fontSize: shape.fontSize, verticalAlign: "middle" as const, fontFamily: shape.fontFamily,
      }
    }
    if (shape.type === "ellipse") {
      const { center, radii } = shape
      return {
        ...shared, type: shape.type, x: center.x - radii.x, y: center.y - radii.y,
        width: 2 * radii.x, height: 2 * radii.y, strokeWidth: shape.strokeWidth,
        ...(shape.tag.role === "marker" ? markerStyle(ink) : {}),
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
  return native.map((e, i) => {
    const shape = shapes[i]
    if (shape.type === "text" && shape.bounds && e.type === "text") {
      const shift = shape.textAlign === "center" ? 0.5 : shape.textAlign === "right" ? 1 : 0
      const { width, height } = shape.bounds
      return { ...e, index: null, x: shape.anchor.x - shift * width, y: shape.anchor.y - height / 2, width, height }
    }
    return { ...e, index: null }
  })
}

export function createRadar(config: RadarConfig, center: Point, radii: Point, groupId: string): Element[] {
  if (!isRadarConfig(config) || ![radii.x, radii.y].every(r => Number.isFinite(r) && r > 0) || !groupId ||
      !Number.isFinite(center.x) || !Number.isFinite(center.y)) throw new Error("Invalid radar")
  return materialize(layout(config, center, radii), config, groupId)
}

// Styles are native, independently editable properties. Validate the structural
// data and the live geometry, without comparing pigments, stroke or font to a theme.
function matches(e: Element, shape: Shape, radii: Point, reading = false, fontChange = false, reflow = false): boolean {
  const radius = Math.min(radii.x, radii.y)
  const epsilon = Math.max(0.0001, radius * 0.00001)
  if (![e.x, e.y, e.width, e.height].every(Number.isFinite)) return false
  if (shape.type === "text") {
    if (e.type !== "text" || e.text !== shape.text || e.originalText !== shape.text ||
        e.containerId || !e.autoResize || e.width <= 0 || e.height <= 0 ||
        !Number.isFinite(e.fontSize) || e.fontSize <= 0 || !Number.isFinite(e.lineHeight)) return false
    if (shape.bounds && (Math.abs(e.width - shape.bounds.width) > epsilon ||
        Math.abs(e.height - shape.bounds.height) > epsilon)) return false
    // Native font changes keep one edge or the centre fixed. Allow the temporary
    // offset until the pair is laid out again in the new metrics.
    const x = e.x + e.width * (shape.textAlign === "center" ? 0.5 : shape.textAlign === "right" ? 1 : 0)
    const dx = Math.abs(x - shape.anchor.x)
    const dy = Math.abs(e.y + e.height / 2 - shape.anchor.y)
    if (reading) {
      // An XL → S transition can move a number by more than the width of its
      // label. Only allow this latitude when typography has actually shifted.
      // The outermost of twelve tightly packed rows can move by three
      // line heights while the native inspector switches between XL and S.
      return fontChange || reflow
        ? dx <= Math.max(shape.pairWidth * 1.5, radius * 0.5) && dy <= Math.max(e.height * (reflow ? 3.5 : 1), radius * 0.15)
        : dx <= Math.max(e.fontSize * 0.5, 1) && dy <= Math.max(e.fontSize * 0.1, 1)
    }
    return e.textAlign === shape.textAlign && dx <= epsilon && dy <= epsilon
  }
  if (shape.type === "ellipse") {
    return e.type === "ellipse" && Math.abs(e.width - shape.radii.x * 2) <= epsilon &&
      Math.abs(e.height - shape.radii.y * 2) <= epsilon &&
      Math.abs(e.x + shape.radii.x - shape.center.x) <= epsilon &&
      Math.abs(e.y + shape.radii.y - shape.center.y) <= epsilon
  }
  if (e.type !== "line" || !Array.isArray(e.points) || e.points.length !== shape.vertices.length) return false
  const bounds = size(shape.vertices)
  if (Math.abs(e.width - bounds.width) > epsilon || Math.abs(e.height - bounds.height) > epsilon) return false
  return shape.vertices.every((p, i) => {
    const local = e.points[i]
    return Array.isArray(local) && Number.isFinite(local[0]) && Number.isFinite(local[1]) &&
      Math.abs(e.x + local[0] - p.x) <= epsilon && Math.abs(e.y + local[1] - p.y) <= epsilon
  })
}

export function recognizeRadar(elements: readonly Element[], groupId: string, reflow = false,
  cornersChanged = false): Radar | null {
  if (!groupId) return null
  const members = elements.filter(e => !e.isDeleted && e.groupIds.includes(groupId))
  const parts = new Map<string, Element>()
  for (const e of members) {
    const tag = metadata(e)
    if (e.groupIds.length !== 1 || e.locked || e.angle !== 0 ||
        tag?.kind !== "radar" || tag.schemaVersion !== 1) return null
    if (tag.role !== "polygon" && ("config" in tag || !Number.isInteger(tag.index) ||
        !["axis", "ring", "label", "value", "marker"].includes(tag.role))) return null
    if (parts.has(key(tag))) return null
    parts.set(key(tag), e)
  }
  const polygon = parts.get("polygon")
  const config: unknown = polygon && metadata(polygon).config
  const axis = parts.get("axis0")
  if (!isRadarConfig(config) || polygon?.type !== "line" || axis?.type !== "line" || !Array.isArray(axis.points)) return null
  // Axis 0 gives the vertical radius. Axis 1 always has a positive
  // horizontal component for 3–12 dimensions. Recover both from live lines
  // and require all other axes, guides and vertices to fit the same ellipse.
  const next = parts.get("axis1")
  if (next?.type !== "line" || !Array.isArray(next.points)) return null
  const center = { x: axis.x, y: axis.y }
  const dy = axis.points[1]?.[1]
  const dx = next.points[1]?.[0]
  if (!Number.isFinite(dy) || dy >= 0 || !Number.isFinite(dx) || dx <= 0 ||
      !Number.isFinite(axis.x) || !Number.isFinite(axis.y)) return null
  const rx = dx / Math.sin(2 * Math.PI / config.dims.length)
  const ry = -dy
  if (!Number.isFinite(rx)) return null
  const radii = { x: Math.abs(rx - ry) < ry * 1e-10 ? ry : rx, y: ry }
  // Undo can restore the previous polygon metadata before the grid changes.
  // Accept the other complete grid only during a live native corner change.
  const visual = { ...config }
  if (cornersChanged) {
    if (parts.get("ring0")?.type === "ellipse") visual.grid = "circle"
    else delete visual.grid
  }
  const shapes = layout(visual, center, radii, parts, true)
  if (parts.size !== shapes.length) return null
  const top = parts.get("label0")
  const topShape = shapes.find(s => s.tag.role === "label" && s.tag.index === 0)
  const fontChange = top?.type === "text" && topShape?.type === "text" &&
    (top.fontFamily !== FONT_FAMILY.Excalifont ||
      Math.abs(top.y + top.height / 2 - topShape.anchor.y) > 0.1 ||
      Math.abs(top.fontSize - 20) > 0.01)
  for (const shape of shapes) {
    const member = parts.get(key(shape.tag))
    if (!member || !matches(member, shape, radii, true, fontChange, reflow)) return null
  }
  // The file can be edited by vanilla Excalidraw without this library. Resolve
  // the frame from an axis and data from the polygon. Older charts used
  // the polygon for both, and are never recolored just by opening a file.
  const frame = config.markers ? axis.strokeColor : polygon.strokeColor
  const color = /^#[a-f\d]{6}$/i.test(frame) ? frame : config.color
  const live: RadarConfig = {
    ...visual,
    color,
    fill: polygon.backgroundColor === "transparent" ? "none" : polygon.fillStyle,
    roughness: polygon.roughness,
  }
  const background = polygon.backgroundColor
  if (/^#[a-f\d]{6}(?:7a)?$/i.test(background) && (config.markers || background !== color)) {
    live.fillColor = background.slice(0, 7)
  } else delete live.fillColor
  return { groupId, config: isRadarConfig(live) ? live : config, center, radii, members }
}

// A native unfilled outline has no hit area between its strokes. Use the
// validated outer ring itself, never the rectangular bounds of the group.
export function pickRadar(elements: readonly Element[], point: Point): Radar | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const axis = elements[i]
    const tag = metadata(axis)
    if (axis.isDeleted || axis.type !== "line" || tag?.kind !== "radar" || tag.role !== "axis" ||
        tag.index !== 0 || axis.groupIds.length !== 1) continue
    if (Math.abs(point.y - axis.y) > axis.height) continue
    const radar = recognizeRadar(elements, axis.groupIds[0])
    if (!radar || Math.hypot((point.x - axis.x) / radar.radii.x, (point.y - axis.y) / radar.radii.y) > 1 + 1e-10) continue
    if (radar.config.grid === "circle") return radar
    const ring = radar.members.find(e => metadata(e).role === "ring" &&
      metadata(e).index === radar.config.levels - 1)
    if (ring?.type !== "line") continue
    // Vertices are clockwise in scene coordinates (y points down). A point
    // in the convex polygon lies on the inner side of every directed edge.
    const x = point.x - ring.x
    const y = point.y - ring.y
    if (ring.points.every(([ax, ay], i, vertices) => {
      if (i === vertices.length - 1) return true
      const [bx, by] = vertices[i + 1]
      return (bx - ax) * (y - ay) >= (by - ay) * (x - ax) - 1e-8
    })) return radar
  }
  return null
}

function nativeStyle(e: Element) {
  return {
    strokeColor: e.strokeColor, backgroundColor: e.backgroundColor, fillStyle: e.fillStyle,
    strokeWidth: e.strokeWidth, strokeStyle: e.strokeStyle, roughness: e.roughness,
    roundness: e.roundness, opacity: e.opacity,
  }
}

function replace(previous: Element, next: Element): Element {
  const common = {
    ...nativeStyle(next),
    x: next.x, y: next.y, width: next.width, height: next.height,
    customData: { ...previous.customData, ...next.customData },
  }
  if (previous.type === "line" && next.type === "line") {
    return newElementWith(previous, { ...common, points: next.points })
  }
  if (previous.type === "ellipse" && next.type === "ellipse") return newElementWith(previous, common)
  if (previous.type === "text" && next.type === "text") {
    return newElementWith(previous, {
      ...common, text: next.text, originalText: next.originalText,
      textAlign: next.textAlign, fontSize: next.fontSize, fontFamily: next.fontFamily, lineHeight: next.lineHeight,
    })
  }
  throw new Error("Mismatched radar role")
}

// An undoable native style toggle changes the kind of a ring. A given
// circle can correspond to several polygons as dimensions or levels change.
export type RingPairs = Map<string, Set<string>>

export function updateRadar(elements: readonly Element[], radar: Radar, config: RadarConfig, nativeStyleChange = false,
  pairs?: RingPairs): Element[] {
  if (!isRadarConfig(config)) throw new Error("Invalid radar configuration")
  const existing = new Map(radar.members.map(e => [key(metadata(e)), e]))
  const shapes = layout(config, radar.center, radar.radii, existing)
  const recolor = radar.config.color !== config.color
  const refill = radar.config.fill !== config.fill || config.fillColor !== radar.config.fillColor
  const newLevels = config.levels !== radar.config.levels
  const polygon = existing.get("polygon")!
  const ink = dataColor(config)
  const palette = config.markers && (nativeStyleChange || recolor || refill)
  const opacity = (tag: Role) => guideOpacity(tag, config.levels, polygon.opacity)
  const syncFill = refill || recolor || (palette && polygon.backgroundColor !== fill(config).backgroundColor)
  const changed = shapes.filter(shape => {
    const old = existing.get(key(shape.tag))
    if (!old || !matches(old, shape, radar.radii)) return true
    if (palette && (old.strokeColor !== stroke(shape.tag, config.color, ink) || old.opacity !== opacity(shape.tag))) return true
    if (shape.tag.role === "polygon") return syncFill || !!old.roundness || JSON.stringify(config) !== JSON.stringify(metadata(old).config)
    if (shape.tag.role === "ring") return newLevels || (nativeStyleChange && old.backgroundColor !== "transparent")
    if (shape.tag.role === "marker" && nativeStyleChange) {
      const style = markerStyle(ink)
      return Object.entries(style).some(([k, value]) => old[k as keyof typeof style] !== value)
    }
    return shape.tag.role === "value" && recolor
  })
  function styled(next: Element): Element {
    const tag: Role = metadata(next)
    const old = existing.get(key(tag))
    // New dimensions inherit the current styles of their peers. The outermost
    // ring remains the outline even when the number of grid levels changes.
    let template = old ?? existing.get(tag.role + "0")
    if (!template && tag.role === "value") template = existing.get("label" + tag.index)
    if (tag.role === "ring" && newLevels) {
      template = tag.index === config.levels - 1 ? existing.get("ring" + (radar.config.levels - 1))
        : radar.config.levels > 1 ? existing.get("ring0") : existing.get("axis0")
    }
    if (!template) return next
    const style = nativeStyle(template)
    if (tag.role === "marker") Object.assign(style, markerStyle(ink))
    if (palette) {
      style.strokeColor = stroke(tag, config.color, ink)
      style.opacity = opacity(tag)
    }
    if ((recolor && tag.role === "polygon") || (tag.role === "value" && (recolor || !old))) style.strokeColor = ink
    if (tag.role === "polygon") {
      if (syncFill) Object.assign(style, fill(config))
      style.roughness = config.roughness
    }
    if (tag.role === "polygon" || tag.role === "ring") style.roundness = null
    // A style-only edit need not even round-trip the data coordinates.
    if (tag.role === "polygon" && next.type === "line" && old?.type === "line" &&
        config.dims.length === radar.config.dims.length &&
        config.dims.every((d, i) => d.value === radar.config.dims[i].value)) {
      return { ...old, ...style, customData: next.customData }
    }
    // The inspector paints all closed lines at once. Grid rings must remain
    // transparent so a solid fill can't hide the inner grid and the axes.
    if (tag.role === "ring" && (nativeStyleChange || newLevels)) style.backgroundColor = "transparent"
    return { ...next, ...style }
  }
  const replacements = new Map(materialize(changed, config, radar.groupId).map(e => [key(metadata(e)), styled(e)]))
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
  // Pair only IDs generated by this editor. Restoring a former ring uses its
  // original ID so native undo can later remove the entire original group.
  const inactive = new Map<string, Element>()
  if (pairs && config.grid !== radar.config.grid) {
    for (const e of elements) {
      if (e.isDeleted && e.groupIds.length === 1 && e.groupIds[0] === radar.groupId &&
          metadata(e)?.role === "ring" && pairs.has(e.id)) inactive.set(e.id, e)
    }
  }
  function link(id: string, alternate: string) {
    if (!pairs) return
    if (!pairs.has(id)) pairs.set(id, new Set())
    pairs.get(id)!.add(alternate)
  }
  const reused = new Set<string>()
  const result: Element[] = []
  for (const e of elements) {
    if (e.isDeleted || !e.groupIds.includes(radar.groupId)) {
      result.push(e)
      continue
    }
    const role = key(metadata(e))
    const next = replacements.get(role)
    if (!wanted.has(role)) result.push(newElementWith(e, { isDeleted: true }))
    else if (next && next.type !== e.type) {
      // Native redo can replay an old line's points independently of its
      // bounds. Never use that ID for a ring of different geometry.
      const shape = shapes.find(s => key(s.tag) === role)!
      const previous = Array.from(pairs?.get(e.id) ?? [], id => inactive.get(id))
        .find(candidate => candidate && key(metadata(candidate)) === role &&
          matches(candidate, shape, radar.radii))
      const ring = { ...next, seed: e.seed, link: e.link, frameId: e.frameId,
        boundElements: e.boundElements, customData: { ...e.customData, ...next.customData } }
      result.push(newElementWith(e, { isDeleted: true }))
      if (previous) {
        reused.add(previous.id)
        result.push(newElementWith({ ...ring, id: previous.id, version: previous.version }, {}, true))
      } else {
        link(e.id, ring.id)
        link(ring.id, e.id)
        result.push(ring)
      }
    } else result.push(next ? replace(e, next) : e)
    const additions = insertAfter.get(e.id)
    if (additions) result.push(...additions)
  }
  return reused.size ? result.filter(e => !e.isDeleted || !reused.has(e.id)) : result
}
