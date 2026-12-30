import zhCN from "../src/i18n/locales/zh-CN"
import { describe, expect, it } from "vitest"
import { axisEnd, dataColor, defaultConfig, formatDimensions, isRadarConfig, parseDimensions, projectValue } from "../src/radar/model"
const DEFAULT_CONFIG = defaultConfig(zhCN)

it("pairs native swatches and custom light colors with legible data ink", () => {
  const ink = (fillColor: string) => dataColor({ ...DEFAULT_CONFIG, fillColor })
  expect(["#ffc9c9", "#B2F2BB", "#a5d8ff", "#ffec99"].map(ink))
    .toEqual(["#e03131", "#2f9e44", "#1971c2", "#e67700"])
  expect(ink("#abcdef")).toMatch(/^#[a-f0-9]{6}$/)
  expect(ink("#abcdef")).not.toBe("#abcdef")
  expect(ink("#553399")).toBe("#553399")
  expect(dataColor({ ...DEFAULT_CONFIG, fill: "none" })).toBe(DEFAULT_CONFIG.color)
  expect(dataColor({ ...DEFAULT_CONFIG, markers: undefined })).toBe(DEFAULT_CONFIG.color)
})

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
        for (const radii of [{ x: 67, y: 249 }, { x: 285, y: 104 }]) {
          const tip = axisEnd(c, radii, i, n)
          expect(Math.hypot((tip.x - c.x) / radii.x, (tip.y - c.y) / radii.y)).toBeCloseTo(1, 9)
          const vertex = axisEnd(c, radii, i, n, .73)
          expect(projectValue(c, tip, vertex)).toBe(73)
        }
        for (const t of [-0.4, 0, 0.494, 0.496, 0.5, 0.8, 1, 1.25]) {
          expect(projectValue(c, end, { x: c.x + t * dx - dy, y: c.y + t * dy + dx }))
            .toBe(Math.round(100 * Math.max(0, Math.min(1, t))))
        }
      }
    }
    expect(projectValue(c, c, { x: 9, y: 1 })).toBe(0)
  })
})

describe("plain text dimensions", () => {
  it("round-trips names with spaces and digits and reads two spreadsheet columns", () => {
    const dims = [{ name: "成本 2026", value: 0 }, { name: "B 组", value: 100 }, { name: "3", value: 17 }]
    expect(parseDimensions(formatDimensions(dims))).toEqual({ dims })
    expect(parseDimensions("成本 2026\t0\r\n  B 组   100\r\n\n3\t17\n")).toEqual({ dims })
    expect(parseDimensions(formatDimensions(DEFAULT_CONFIG.dims))).toEqual({ dims: DEFAULT_CONFIG.dims })
  })
  it("reports the physical line with a problem and rejects a partial set", () => {
    for (const line of ["无数值", "42", "指标 -1", "a 101", "B 1.2", "成本 1e2", "名字\t多列\t12", "长".repeat(41) + " 5"]) {
      expect(parseDimensions("甲 10\n\n乙 20\n" + line + "\n丙 30")).toEqual({ line: 4, error: expect.any(String) })
    }
    expect(parseDimensions("甲 1\n乙 2")).toHaveProperty("error")
    expect(parseDimensions("甲 1\n".repeat(13))).toEqual({ line: 13, error: "tooMany" })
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

  it("supports only the default polygon grid and native circles", () => {
    expect(isRadarConfig({ ...DEFAULT_CONFIG, grid: "circle" })).toBe(true)
    for (const grid of [null, true, 0, "ellipse", ""]) {
      expect(isRadarConfig({ ...DEFAULT_CONFIG, grid })).toBe(false)
    }
  })

  it("rejects malformed configuration without coercing input", () => {
    for (const patch of [
      { dims: [] }, { dims: dims(2) }, { dims: dims(13) }, { dims: new Array(3) },
      { rounded: "true" }, { fill: "unknown" }, { levels: 0 }, { levels: 9 }, { levels: 1.5 },
      { roughness: -1 }, { roughness: 5 }, { color: "red" }, { fillColor: "red" }, { showValues: "false" },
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
