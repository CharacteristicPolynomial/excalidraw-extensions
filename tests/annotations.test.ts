import { expect, test } from "vitest"
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types"
import { clearable, localOwner } from "../src/annotations/model"

const mine = localOwner()
const other = "f".repeat(32)
const annotation = { kind: "annotation", schemaVersion: 1, brush: "pen", owner: mine }

function stroke(id: string, data: unknown = annotation, extra = {}) {
  return {
    id, type: "freedraw", groupIds: [], customData: { excalidrawExtensions: data }, ...extra,
  } as unknown as ExcalidrawElement
}

test("annotation ownership survives a scene round trip and does not use drawing style", () => {
  const elements = JSON.parse(JSON.stringify([
    stroke("pen"), stroke("marker", { ...annotation, brush: "highlighter" }),
    stroke("remote", { ...annotation, owner: other }),
    stroke("ordinary", null, { strokeColor: "#e03131" }),
    stroke("line", annotation, { type: "line" }), stroke("radar", { ...annotation, kind: "radar" }),
  ]))
  expect(clearable(elements, localOwner())).toEqual(new Set(["pen", "marker"]))
  expect(clearable(elements)).toEqual(new Set(["pen", "marker", "remote"]))
})

test("clear leaves unknown records, protected elements and existing tombstones alone", () => {
  expect(clearable([
    stroke("version", { ...annotation, schemaVersion: 2 }),
    stroke("owner", { ...annotation, owner: "invalid" }),
    stroke("brush", { ...annotation, brush: "unknown" }),
    stroke("locked", annotation, { locked: true }),
    stroke("grouped", annotation, { groupIds: ["g"] }),
    stroke("bound", annotation, { boundElements: [{ id: "a", type: "arrow" }] }),
    stroke("deleted", annotation, { isDeleted: true }),
    stroke("frame", null, { type: "frame", locked: true }),
    stroke("framed", annotation, { frameId: "frame" }),
  ])).toEqual(new Set())
})
