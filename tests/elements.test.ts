import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import { recognizeRadar } from "../src/radar/elements"
import { DEFAULT_CONFIG } from "../src/radar/model"

// The fixture was serialized by 0.18.1. Recognition only needs this font ID,
// so the Node suite needn't initialize the browser renderer or mock a canvas.
vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: { Excalifont: 5 } }))

const json = readFileSync(new URL("../examples/radar.excalidraw", import.meta.url), "utf8")
function sample(): ExcalidrawElement[] {
  return JSON.parse(json).elements
}
const groupId = sample()[0].groupIds[0]
const role = (e: ExcalidrawElement) => e.customData!.excalidrawExtensions

describe("native .excalidraw fixture", () => {
  it("round-trips one flat group with a single copy of its configuration", () => {
    const elements = sample()
    const configs = elements.filter(e => role(e).config)
    expect(configs.map(e => role(e).role)).toEqual(["polygon"])
    expect(configs[0].fillStyle).toBe("hachure")
    for (const e of elements) {
      expect(e.groupIds).toEqual([groupId])
      expect(["line", "text"]).toContain(e.type)
      if (e.type === "line" && role(e).role !== "axis") {
        expect(e.points[0]).toEqual([0, 0])
        expect(e.points.at(-1)).toEqual(e.points[0])
      }
    }
    const restored = JSON.parse(JSON.stringify(elements))
    expect(recognizeRadar(restored.reverse(), groupId)?.config).toEqual(DEFAULT_CONFIG)
    expect(JSON.stringify(restored.reverse())).toEqual(JSON.stringify(elements))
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
    expect(first.config).toEqual(DEFAULT_CONFIG)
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
    role(root).config.dims[1].value = 50
    expect(recognizeRadar(elements, groupId)).toBeNull()
    role(root).config.dims[1].value = 80
    role(root).schemaVersion = 2
    const before = JSON.stringify(elements)
    expect(recognizeRadar(elements, groupId)).toBeNull()
    expect(JSON.stringify(elements)).toBe(before)
  })
})
