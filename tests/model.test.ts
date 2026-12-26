import { describe, expect, it } from "vitest"
import { axisEnd, DEFAULT_CONFIG, isRadarConfig, projectValue } from "../src/radar/model"

describe("radar geometry", () => {
  const c = { x: 27, y: -49 }

  it("starts at 12 o'clock and proceeds clockwise", () => {
    expect([0, 1, 2, 3].map(i => axisEnd(c, 100, i, 4))).toEqual([
      { x: 27, y: -149 }, { x: 127, y: -49 }, { x: 27, y: 51 }, { x: -73, y: -49 },
    ])
  })

  it("projects onto each axis, ignoring perpendicular motion and clamping to the segment", () => {
    for (let n = 3; n <= 12; n++) {
      for (let i = 0; i < n; i++) {
        const end = axisEnd(c, 164, i, n)
        const dx = end.x - c.x
        const dy = end.y - c.y
        expect(Math.hypot(dx, dy)).toBeCloseTo(164)
        for (const t of [-0.4, 0, 0.494, 0.496, 0.5, 0.8, 1, 1.25]) {
          expect(projectValue(c, end, { x: c.x + t * dx - dy, y: c.y + t * dy + dx }))
            .toBe(Math.round(100 * Math.max(0, Math.min(1, t))))
        }
      }
    }
    expect(projectValue(c, c, { x: 9, y: 1 })).toBe(0)
  })
})

describe("schema version 1", () => {
  const dims = (n: number) => Array.from({ length: n }, (_, i) => ({
    name: "中文维度 " + i, value: i % 2 === 0 ? 0 : 100,
  }))

  it("supports 3 to 12 dimensions and integer endpoints", () => {
    expect(isRadarConfig(DEFAULT_CONFIG)).toBe(true)
    for (let n = 3; n <= 12; n++) {
      expect(isRadarConfig({ ...DEFAULT_CONFIG, dims: dims(n) })).toBe(true)
    }
  })

  it("rejects malformed configuration without coercing input", () => {
    for (const patch of [
      { dims: [] }, { dims: dims(2) }, { dims: dims(13) }, { dims: new Array(3) },
      { fill: "unknown" }, { levels: 0 }, { levels: 9 }, { levels: 1.5 },
      { roughness: -1 }, { roughness: 5 }, { color: "red" }, { showValues: "false" },
    ]) expect(isRadarConfig({ ...DEFAULT_CONFIG, ...patch })).toBe(false)
    for (const patch of [
      { value: NaN }, { value: Infinity }, { value: -1 }, { value: 101 }, { value: 80.5 },
      { value: "90" }, { name: "" }, { name: " \t" }, { name: "多\n行" }, { name: "长".repeat(41) },
    ]) {
      const item = { ...DEFAULT_CONFIG.dims[0], ...patch }
      expect(isRadarConfig({ ...DEFAULT_CONFIG, dims: [...dims(2), item] })).toBe(false)
    }
    for (const invalid of [null, undefined, 0, "{}", [], {}]) expect(isRadarConfig(invalid)).toBe(false)
  })
})
