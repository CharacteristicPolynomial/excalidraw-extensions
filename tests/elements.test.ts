import zhCN from "../src/i18n/locales/zh-CN"
import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import { pickRadar, recognizeRadar, updateRadar } from "../src/radar/elements"
import { defaultConfig } from "../src/radar/model"
const sampleLabels = ["准确率", "时效性", "鲁棒性", "资源效率", "覆盖度", "预测能力"]
const SAMPLE_CONFIG = defaultConfig(zhCN)
SAMPLE_CONFIG.dims = SAMPLE_CONFIG.dims.map((dim, i) => ({ ...dim, name: sampleLabels[i] }))

// Both fixtures were serialized by 0.18.1. Pass through line geometry and
// patches here to test the diff independently of native rendering in Playwright.
vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Excalifont: 5 },
  convertToExcalidrawElements: (shapes: { text?: string }[]) =>
    shapes.map((shape, i) => ({ ...shape, id: "new-" + i, isDeleted: false, angle: 0,
      ...(shape.text ? { originalText: shape.text, lineHeight: 1.25 } : {}) })),
  newElementWith: (original: object, patch: object) => ({ ...original, ...patch }),
}))

const json = readFileSync(new URL("../examples/radar.excalidraw", import.meta.url), "utf8")
const legacy = readFileSync(new URL("fixtures/radar-v0.1.1.excalidraw", import.meta.url), "utf8")
function sample(): ExcalidrawElement[] {
  return JSON.parse(json).elements
}
const groupId = sample()[0].groupIds[0]
const role = (e: ExcalidrawElement) => e.customData!.excalidrawExtensions

describe("native .excalidraw fixture", () => {
  it("keeps medium labels and values together immediately outside the chart", () => {
    const elements = sample()
    const radar = recognizeRadar(elements, groupId)!
    expect(radar.radii).toEqual({ x: 164, y: 164 })
    const at = (part: string, i: number) => elements.find(e => role(e).role === part && role(e).index === i)!
    for (let i = 0; i < radar.config.dims.length; i++) {
      const name = at("label", i)
      const value = at("value", i)
      for (const el of [name, value]) expect(el).toMatchObject({ type: "text", fontSize: 20, fontFamily: 5 })
      expect(value.y).toBeCloseTo(name.y)
      expect(value.x - name.x - name.width).toBeCloseTo(7)
      if (i === 0 || i === 3) {
        expect((name.x + value.x + value.width) / 2).toBeCloseTo(radar.center.x)
        const edge = i === 0 ? name.y + name.height : name.y
        expect(Math.abs(edge - radar.center.y) - radar.radii.y).toBeCloseTo(9)
      }
    }
  })

  it.each([["stacked 0.1.x", legacy], ["inline", json]])(
    "recognizes the %s layout after resizing and preserves native styles during edits", (_, source) => {
      const original: ExcalidrawElement[] = JSON.parse(source).elements
      const elements = original.map(e => {
        const pos = { x: e.x * 1.5 - 34, y: e.y * 1.5 + 62, width: e.width * 1.5, height: e.height * 1.5 }
        if (e.type === "text") return { ...e, ...pos, fontSize: e.fontSize * 1.5 }
        if (e.type === "ellipse") return { ...e, ...pos }
        if (e.type !== "line") throw new Error("Unexpected element")
        const points = e.points.map(([x, y]) => [x * 1.5, y * 1.5]) as typeof e.points
        return { ...e, ...pos, points, strokeWidth: 4 }
      })
      const before = JSON.stringify(elements)
      const radar = recognizeRadar(elements, elements[0].groupIds[0])!
      expect(radar.radii.x).toBeCloseTo(246)
      expect(radar.radii.y).toBeCloseTo(246)
      const result = updateRadar(elements, radar, { ...radar.config, fill: "solid" })
      expect(JSON.stringify(elements)).toEqual(before)
      expect(recognizeRadar(result, radar.groupId)?.config.fill).toEqual("solid")
      result.forEach((e, i) => {
        if (role(e).role === "polygon") expect(e).toMatchObject({ id: elements[i].id, strokeWidth: 4 })
        else expect(e).toBe(elements[i])
      })
    },
  )

  it("round-trips one flat group with a single copy of its configuration", () => {
    const elements = sample()
    const configs = elements.filter(e => role(e).config)
    expect(configs.map(e => role(e).role)).toEqual(["polygon"])
    expect(configs[0].fillStyle).toBe("hachure")
    for (const e of elements) {
      expect(e.groupIds).toEqual([groupId])
      expect(["line", "text", "ellipse"]).toContain(e.type)
      if (e.type === "line" && role(e).role !== "axis") {
        expect(e.points[0]).toEqual([0, 0])
        expect(e.points.at(-1)).toEqual(e.points[0])
      }
    }
    const restored = JSON.parse(JSON.stringify(elements))
    expect(recognizeRadar(restored.reverse(), groupId)?.config).toEqual(SAMPLE_CONFIG)
    expect(JSON.stringify(restored.reverse())).toEqual(JSON.stringify(elements))
  })

  it("round-trips concentric circles and preserves the straight data line and third-party fields", () => {
    const elements = sample()
    const original = recognizeRadar(elements, groupId)!
    const pairs = new Map<string, Set<string>>()
    const data = elements.find(e => role(e).role === "polygon")!
    const ring = elements.find(e => role(e).role === "ring")!
    ring.customData!.thirdParty = { note: "preserved" }
    const round = updateRadar(elements, original, { ...original.config, grid: "circle" }, true, pairs)
    const restored = recognizeRadar(JSON.parse(JSON.stringify(round)), groupId)!
    expect(restored.config.grid).toBe("circle")
    expect(restored.members.find(e => e.id === data.id)).toMatchObject({
      type: "line", roundness: null, points: data.type === "line" ? data.points : [],
    })
    const circles = restored.members.filter(e => e.type === "ellipse" && role(e).role === "ring")
    expect(circles.map(e => e.width)).toEqual([82, 164, 246, 328])
    expect(circles[0].customData!.thirdParty).toEqual({ note: "preserved" })
    for (const change of [{ x: circles[0].x + 1 }, { height: 81 }, { width: 81 }]) {
      const broken = restored.members.map(e => e === circles[0] ? { ...e, ...change } : e)
      expect(recognizeRadar(broken, groupId)).toBeNull()
    }
    const sharp = updateRadar(round, restored, original.config, true, pairs)
    const back = recognizeRadar(sharp, groupId)!
    expect(back.config).toEqual(original.config)
    expect(back.members.map(e => e.id)).toEqual(elements.map(e => e.id))
    expect(new Set(sharp.map(e => e.id)).size).toBe(sharp.length)
    const mismatch = JSON.parse(JSON.stringify(round))
    delete mismatch.find((e: ExcalidrawElement) => e.id === data.id).customData.excalidrawExtensions.config.grid
    expect(recognizeRadar(mismatch, groupId)).toBeNull()
  })

  it("picks the live outer shape only for complete, editable radar groups", () => {
    const elements = sample().reverse()
    const source = recognizeRadar(elements, groupId)!
    const point = (x: number, y: number) => ({ x: source.center.x + x, y: source.center.y + y })
    expect(pickRadar(elements, point(125, -35))?.groupId).toBe(groupId)
    expect(pickRadar(elements, point(153, 0))).toBeNull()
    const round = updateRadar(elements, source, { ...source.config, grid: "circle" })
    expect(pickRadar(round, point(153, 0))?.groupId).toBe(groupId)
    expect(pickRadar(round, point(130, 130))).toBeNull()
    for (const invalid of [
      elements.slice(1), elements.map(e => ({ ...e, locked: true })),
      elements.map(e => ({ ...e, groupIds: [] })), elements.map(e => ({ ...e, customData: undefined })),
    ]) expect(pickRadar(invalid, source.center)).toBeNull()
  })

  it("recognizes native style overrides without writing to a newly opened file", () => {
    const elements = sample().map(e => ({
      ...e, strokeColor: "#e03131", backgroundColor: "#b2f2bb", fillStyle: "cross-hatch" as const,
      opacity: 65, strokeWidth: 4, roughness: 2, strokeStyle: "dashed" as const,
    }))
    const saved = JSON.stringify(elements)
    const chart = recognizeRadar(elements, groupId)!
    expect(chart.config).toMatchObject({
      color: "#e03131", fillColor: "#b2f2bb", roughness: 2, fill: "cross-hatch",
    })
    expect(JSON.stringify(elements)).toBe(saved)
    const synced = updateRadar(elements, chart, chart.config, true)
    expect(JSON.stringify(elements)).toBe(saved)
    for (const [i, e] of synced.entries()) {
      const { role: part, index } = role(e)
      const guide = part === "axis" || (part === "ring" && index < 3)
      const marker = part === "marker"
      expect(e).toMatchObject({ id: elements[i].id, opacity: guide ? 16 : 65,
        strokeColor: ["marker", "polygon", "value"].includes(part) ? "#2f9e44" : "#e03131",
        strokeWidth: marker ? 1 : 4, strokeStyle: marker ? "solid" : "dashed" })
      if (role(e).role === "ring") expect(e.backgroundColor).toBe("transparent")
      else if (role(e).role === "polygon") {
        expect(e.backgroundColor).toBe("#b2f2bb")
        expect(role(e).config).toEqual(chart.config)
      } else if (marker) expect(e).toMatchObject({ backgroundColor: "#2f9e44", fillStyle: "solid" })
      else if (part === "label") expect(e).toBe(elements[i])
    }
    const current = recognizeRadar(synced, groupId)!
    const same = updateRadar(synced, current, current.config, true)
    expect(same.every((e, i) => e === synced[i])).toBe(true)
  })

  it("isolates the copy after changing every ID and translating its native elements", () => {
    const original = sample()
    const copy = sample().map((e, index) => ({
      ...e, groupIds: ["copy"], id: String(index), x: e.x + 700, y: e.y - 100,
    }))
    const root = copy.find(e => role(e).role === "polygon")!
    role(root).config.dims[0].name = "新名称"
    const scene = [...original, ...copy.map(e => e.type === "text" && e.text === "准确率"
      ? { ...e, text: "新名称", originalText: "新名称" } : e)]
    const first = recognizeRadar(scene, groupId)!
    const second = recognizeRadar(scene, "copy")!
    expect(first.config).toEqual(SAMPLE_CONFIG)
    expect(second.config.dims[0].name).toBe("新名称")
    expect(second.center.x - first.center.x).toBe(700)
    expect(second.center.y - first.center.y).toBe(-100)
    expect(second.members.every(e => e.groupIds[0] === "copy")).toBe(true)
  })

  it("allows identical tombstones but refuses missing, extra, locked or ungrouped parts", () => {
    const elements = sample()
    const [ring, ...others] = elements
    const extra = { ...ring, id: "extra" }
    expect(recognizeRadar([...elements, { ...extra, isDeleted: true }], groupId)).toBeTruthy()
    expect(recognizeRadar([...elements, extra], groupId)).toBeNull()
    expect(recognizeRadar(others, groupId)).toBeNull()
    for (const change of [
      { locked: true }, { isDeleted: true }, { groupIds: [] }, { groupIds: [groupId, "outer"] },
      { customData: {} }, { angle: 0.1 as ExcalidrawElement["angle"] },
      { x: ring.x + 1 }, { width: ring.width * 2 },
    ]) expect(recognizeRadar([{ ...ring, ...change }, ...others], groupId)).toBeNull()
    expect(recognizeRadar(elements.map(e => ({ ...e, groupIds: [] })), groupId)).toBeNull()
    expect(recognizeRadar(elements.map(e => ({ ...e, customData: undefined })), groupId)).toBeNull()
  })

  it("does not repair malformed geometry, value text or an unsupported schema", () => {
    const elements = sample()
    const root = elements.find(e => role(e).role === "polygon")!
    const text = elements.map(e => e.type === "text" && role(e).role === "value"
      ? { ...e, text: "0", originalText: "0" } : e)
    expect(recognizeRadar(text, groupId)).toBeNull()
    const broken = elements.map(e => e.type === "line" && e.id === root.id
      ? { ...e, points: e.points.slice(0, -1) } : e)
    expect(recognizeRadar(broken, groupId)).toBeNull()
    const detached = elements.map(e => role(e).role === "label" && role(e).index === 1
      ? { ...e, x: e.x + 200 } : e)
    expect(recognizeRadar(detached, groupId)).toBeNull()
    role(root).config.dims[1].value = 50
    expect(recognizeRadar(elements, groupId)).toBeNull()
    role(root).config.dims[1].value = 80
    role(root).schemaVersion = 2
    const before = JSON.stringify(elements)
    expect(recognizeRadar(elements, groupId)).toBeNull()
    expect(JSON.stringify(elements)).toBe(before)
  })
})
