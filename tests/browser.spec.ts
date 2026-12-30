import pkg from "../package.json" with { type: "json" }
import { format, locales } from "../src/i18n"
import { expect, test, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

type TestWindow = Window & { __draw?: ExcalidrawImperativeAPI }
type Point = { x: number; y: number }
type Metadata = {
  kind?: string; source?: string; schemaVersion?: number
  role: string
  index: number
  config?: {
    dims: { name: string; value: number }[]
    grid?: "circle"; markers?: boolean; fill: string; levels: number; color: string; showValues: boolean
  }
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const tools = (page: Page) => page.getByTitle("增强工具", { exact: true })
const placementLabel = (page: Page) => page.getByTestId("placement-label")
const radarGhost = (page: Page) => page.getByTestId("radar-ghost")
const activeTool = (page: Page) => page.evaluate(() => (window as TestWindow).__draw!.getAppState().activeTool.type)
const handle = (page: Page, index = 0) => page.getByTestId(`radar-handle-${index}`)
const handles = (page: Page) => page.getByTestId(/^radar-handle-\d+$/)
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const batch = (page: Page) => field(page, "维度文本")
const levels = (page: Page) => field(page, "网格层数")
const values = (page: Page) => field(page, "显示数值")

function radarRows(s: Scene) {
  return selected(s).meta!.config!.dims.map(d => d.name + " " + d.value)
}

async function checkRadarDraft(page: Page, source: string, group: string) {
  await expect.poll(() => page.evaluate(group => {
    const api = (window as TestWindow).__draw!
    const state = api.getAppState()
    const live = api.getSceneElements()
    const drafts = live.filter(e => {
      const tag = e.customData?.excalidrawExtensions
      return tag?.kind === "radar" && tag.schemaVersion === 1 && tag.role === "source"
    })
    const [draft] = drafts
    return {
      originals: live.filter(e => e.groupIds.includes(group)).length,
      drafts: drafts.length,
      text: draft?.type === "text" ? draft.originalText : null,
      groups: draft?.groupIds,
      editing: !!draft && draft.id === state.editingTextElement?.id,
      editingGroup: !!state.editingGroupId,
      selected: Object.values(state.selectedElementIds).some(Boolean) ||
        Object.values(state.selectedGroupIds).some(Boolean),
    }
  }, group)).toEqual({
    originals: 0, drafts: 1, text: source || " ", groups: [],
    editing: true, editingGroup: false, selected: false,
  })
}

async function editData(page: Page, label = "维度文本", at?: Point) {
  const s = await scene(page)
  const [c, end] = member(s, "axis", 0).points
  // Avoid the center itself, where several zero-valued handles can coincide.
  const offset = Math.hypot(end.x - c.x, end.y - c.y) * .18
  const p = view(s, { x: c.x + (at?.x ?? offset), y: c.y + (at?.y ?? offset) })
  await page.mouse.dblclick(p.x, p.y)
  const input = field(page, label)
  await expect(input).toBeFocused()
  await expect(handles(page)).toHaveCount(0)
  await checkRadarDraft(page, radarRows(s).join("\n"), selected(s).group)
  return input
}

async function chartRows(page: Page) {
  return radarRows(await scene(page))
}

async function commitLines(page: Page, lines: string[]) {
  const input = await editData(page)
  await input.fill(lines.join("\n"))
  await input.press("Control+Enter")
  await expect(input).toHaveCount(0)
  await expect(handles(page)).toHaveCount(lines.length)
}

function dataPoint(s: Scene, index: number) {
  return selected(s)?.points[index]
}

async function open(page: Page, plain = false) {
  await page.goto(plain ? "/?plain=1&e2e=1" : "/?e2e=1")
  await ready(page)
  if (!plain) await expect(tools(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
}

async function ready(page: Page, previousId?: string) {
  await page.waitForFunction(id => {
    const api = (window as TestWindow).__draw
    return api && api.id !== id && api.getAppState().width > 0 && !api.getAppState().isLoading
  }, previousId, { timeout: 15_000 })
}

// All observations come from the public API. Interactions use the same controls as a user.
async function scene(page: Page) {
  return page.evaluate(() => {
    const api = (window as TestWindow).__draw!
    const { scrollX, scrollY, offsetLeft, offsetTop, width, height, zoom, selectedElementIds } = api.getAppState()
    const elements = api.getSceneElements().map(el => ({
      id: el.id, type: el.type, x: el.x, y: el.y, width: el.width, height: el.height,
      fileId: el.type === "image" ? el.fileId : null,
      group: el.groupIds[0], selected: !!selectedElementIds[el.id],
      text: el.type === "text" ? el.text : "",
      fontSize: el.type === "text" ? el.fontSize : null,
      points: el.type === "line" ? el.points.map(([x, y]) => ({ x: el.x + x, y: el.y + y })) : [],
      meta: el.customData?.excalidrawExtensions as Metadata | undefined,
    }))
    return { id: api.id, elements, scrollX, scrollY, offsetLeft, offsetTop, width, height, zoom: zoom.value }
  })
}

type Scene = Awaited<ReturnType<typeof scene>>
const polygons = (s: Scene) => s.elements.filter(el => el.meta?.role === "polygon")
const selected = (s: Scene) => polygons(s).find(el => el.selected)!
const member = (s: Scene, role: string, index: number) => s.elements.find(el =>
  el.group === selected(s).group && el.meta?.role === role && el.meta.index === index)!
const view = (s: Scene, p: Point) => ({
  x: (p.x + s.scrollX) * s.zoom + s.offsetLeft,
  y: (p.y + s.scrollY) * s.zoom + s.offsetTop,
})
function axisPoint(s: Scene, index: number, percent: number) {
  const [c, e] = member(s, "axis", index).points
  return { x: c.x + (e.x - c.x) * percent / 100, y: c.y + (e.y - c.y) * percent / 100 }
}

async function checkNewChart(page: Page, m = locales["zh-CN"]) {
  const initial = [90, 80, 65, 85, 70, 55].map((value, i) => format(m.dimension, i + 1) + " " + value)
  await expect(handles(page)).toHaveCount(6)
  await expect(field(page, m.batch)).toHaveCount(0)
  await expect(page.locator(".xee-radar-source")).toHaveCount(0)
  await expect(placementLabel(page)).toBeHidden()
  await expect(radarGhost(page)).toBeHidden()
  await expect.poll(() => activeTool(page)).toBe("selection")
  expect(await chartRows(page)).toEqual(initial)
}

async function armChart(page: Page, floating = true) {
  await tools(page).click()
  const sidebar = page.getByRole("tabpanel")
  if (floating) {
    await expect(sidebar).toBeHidden()
    await button(page, "雷达图").click()
  } else {
    await expect(page.getByRole("tab", { name: "增强工具", exact: true })).toBeVisible()
    await sidebar.getByRole("button", { name: "雷达图", exact: true }).click()
    await expect(sidebar).toBeHidden()
  }
  await expect.poll(() => activeTool(page)).toBe("custom")
  await expect(batch(page)).toHaveCount(0)
}

function midpoint(s: Scene) {
  return { x: s.offsetLeft + s.width / 2, y: s.offsetTop + s.height / 2 }
}

async function dragCenteredChart(page: Page, m = locales["zh-CN"]) {
  const before = await scene(page)
  const { x, y } = midpoint(before)
  const radius = 164 * before.zoom
  await drag(page, { x: x - radius, y: y - radius }, { x: x + radius, y: y + radius })
  await expect.poll(async () => polygons(await scene(page)).length).toBe(polygons(before).length + 1)
  await checkNewChart(page, m)
}

async function insert(page: Page, floating = true) {
  await armChart(page, floating)
  await dragCenteredChart(page)
  await expect(page.locator(".xee-panel")).toHaveCount(0)
  await expect(page.getByTestId("radar-add-axis")).toHaveCount(0)
  await expect(button(page, "添加维度")).toHaveCount(0)
  await expect(button(page, "编辑数据")).toHaveCount(0)
  const s = await scene(page)
  expect(s.elements.filter(el => el.group === selected(s).group).every(el => el.selected)).toBe(true)
  return s
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up()
}

async function startVertexDrag(page: Page, index: number, percent: number) {
  const s = await scene(page)
  const from = await handle(page, index).boundingBox()
  expect(from).toBeTruthy()
  const expected = view(s, dataPoint(s, index))
  const x = from!.x + from!.width / 2
  const y = from!.y + from!.height / 2
  expect(Math.hypot(x - expected.x, y - expected.y)).toBeLessThan(1.5)
  const to = view(s, axisPoint(s, index, percent))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  return s
}

async function dragVertex(page: Page, index: number, percent: number, cancel?: "Escape" | "pointercancel") {
  const s = await startVertexDrag(page, index, percent)
  if (cancel) {
    await expect(handle(page, index)).toHaveAccessibleName(`${selected(s).meta!.config!.dims[index].name} ${percent}`)
    expect(selected(await scene(page)).meta).toEqual(selected(s).meta)
    if (cancel === "Escape") await page.keyboard.press("Escape")
    else await handle(page, index).dispatchEvent("pointercancel", { pointerId: 1 })
  }
  await page.mouse.up()
}

async function checkVertex(page: Page, index: number, value: number) {
  await expect.poll(async () => {
    const s = await scene(page)
    const point = dataPoint(s, index)
    if (!point) return null
    const target = axisPoint(s, index, value)
    if (selected(s).meta?.config?.markers) {
      const dot = member(s, "marker", index)
      if (dot?.type !== "ellipse" || Math.hypot(dot.x + dot.width / 2 - target.x, dot.y + dot.height / 2 - target.y) > 0.1) return null
    }
    return [
      selected(s).meta!.config!.dims[index].value,
      Number(member(s, "value", index).text.replace("%", "")),
      Math.hypot(point.x - target.x, point.y - target.y) < 0.1,
    ]
  }).toEqual([value, value, true])
}

// Clicking the centre of a native text item avoids the extension's vertex buttons.
function labelCenter(s: Scene, index: number) {
  const label = member(s, "label", index)
  return view(s, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
}

async function moveGroup(page: Page, dx: number, dy: number) {
  const before = await scene(page)
  const from = labelCenter(before, 0)
  await drag(page, from, { x: from.x + dx, y: from.y + dy })
  await expect.poll(async () => selected(await scene(page))?.x).toBeCloseTo(
    selected(before).x + dx / before.zoom, 0)
  await expect(handle(page)).toBeVisible()
}

async function exportFile(page: Page, mode: "click" | "snapshot" = "click") {
  const pending = page.waitForEvent("download")
  const trigger = button(page, "导出")
  // Capture what autosave sees without a pointer-down committing the current editor.
  if (mode === "snapshot") await trigger.evaluate((el: HTMLElement) => el.click())
  else await trigger.click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/\.excalidraw$/)
  const chunks: Buffer[] = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function loadFile(page: Page, buffer: Buffer) {
  const { id } = await scene(page)
  const pending = page.waitForEvent("filechooser")
  await button(page, "导入").click()
  await (await pending).setFiles({ name: "radar.excalidraw", mimeType: "application/json", buffer })
  await ready(page, id)
}

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
  await open(page)
})

const palette = (page: Page) => page.getByRole("group", { name: "标注模式", exact: true })
async function annotate(page: Page) {
  await tools(page).click()
  await button(page, "标注模式").click()
  await expect(palette(page)).toBeVisible()
  await expect(page.locator(".xee-ink-strip")).toHaveCount(0)
}
const inkInspector = (page: Page) => page.getByRole("region", { name: "选定形状操作" })
async function inkScene(page: Page) {
  return page.evaluate(() => {
    const api = (window as TestWindow).__draw!
    const state = api.getAppState()
    return {
      tool: state.activeTool.type,
      style: [state.currentItemStrokeColor, state.currentItemStrokeWidth, state.currentItemOpacity],
      strokes: api.getSceneElements().filter(e => e.type === "freedraw").map(e => ({
        id: e.id, points: e.points.length, width: e.strokeWidth, color: e.strokeColor, opacity: e.opacity,
        meta: e.customData?.excalidrawExtensions,
      })),
    }
  })
}
const mark = (page: Page, y: number) => drag(page, { x: 400, y }, { x: 760, y: y + 30 })

test("Annotations use native ink, separate brush settings and one undo per stroke or sweep", async ({ page }) => {
  const before = await inkScene(page)
  const positions = () => Promise.all(["更多工具", "增强工具", "撤销", "重做"].map(async name => {
    const box = await button(page, name).boundingBox()
    expect(box).not.toBeNull()
    return box!
  }))
  const original = await positions()
  await annotate(page)
  expect(await positions()).toEqual(original)
  const redo = original[3]
  const controls = (await palette(page).boundingBox())!
  const gap = controls.x - redo.x - redo.width
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(20)
  expect(Math.abs(controls.y + controls.height / 2 - redo.y - redo.height / 2)).toBeLessThan(4)
  await expect(palette(page).getByRole("button", { name: "蓝色" })).toHaveCount(0)
  await expect(palette(page).getByRole("button", { name: "粗", exact: true })).toHaveCount(0)
  await tools(page).click()
  await expect(page.locator(".xee-choices").getByRole("button")).toHaveText(["Markdown", "雷达图", "标注模式"])
  await page.keyboard.press("Escape")
  await expect(page.locator(".xee-choices")).toBeHidden()
  await expect(palette(page)).toBeVisible()
  await mark(page, 300)
  const [pen] = (await inkScene(page)).strokes
  expect(pen.points).toBeGreaterThan(9)
  expect(pen).toMatchObject({ color: "#e03131", opacity: 100, width: 2,
    meta: { kind: "annotation", schemaVersion: 1, brush: "pen" } })
  await inkInspector(page).getByRole("button", { name: "#1971c2", exact: true }).click()
  await inkInspector(page).getByTitle("特粗", { exact: true }).click()
  expect((await inkScene(page)).style).toEqual(["#1971c2", 4, 100])
  await button(page, "荧光笔").click()
  await mark(page, 390)
  const pair = (await inkScene(page)).strokes
  expect(pair[1]).toMatchObject({ opacity: 42, color: "#ffda21", width: 7,
    meta: { brush: "highlighter", owner: pen.meta.owner } })
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await inkScene(page)).strokes).toEqual([pen])
  await page.keyboard.press("Control+Shift+z")
  await expect.poll(async () => (await inkScene(page)).strokes).toEqual(pair)
  await palette(page).getByRole("button", { name: "画笔", exact: true }).click()
  expect((await inkScene(page)).style).toEqual(["#1971c2", 4, 100])
  await button(page, "清除我的标注").click()
  await expect.poll(async () => (await inkScene(page)).strokes).toEqual([])
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await inkScene(page)).strokes).toEqual(pair)
  await button(page, "结束标注").click()
  await expect(palette(page)).toBeHidden()
  expect(await positions()).toEqual(original)
  expect(await inkScene(page)).toEqual({ ...before, strokes: pair })
})

test("Annotations distinguish two authors after export and preserve ordinary strokes and charts", async ({ page, context }) => {
  const original = await insert(page)
  await page.mouse.click(350, 260)
  await page.keyboard.press("p")
  await expect.poll(async () => (await inkScene(page)).tool).toBe("freedraw")
  await mark(page, 290)
  await annotate(page)
  await mark(page, 360)
  const [plain, theirs] = (await inkScene(page)).strokes
  expect(plain.meta).toBeUndefined()
  const file = await exportFile(page)
  const peer = await context.newPage()
  await open(peer, true)
  await loadFile(peer, file)
  expect((await inkScene(peer)).strokes).toEqual([plain, theirs])
  await open(peer)
  await loadFile(peer, file)
  await annotate(peer)
  await mark(peer, 460)
  const own = (await inkScene(peer)).strokes[2]
  expect(own.meta.owner).not.toEqual(theirs.meta.owner)
  await button(peer, "清除我的标注").click()
  await expect.poll(async () => (await inkScene(peer)).strokes).toEqual([plain, theirs])
  await button(peer, "清除标注").click()
  await button(peer, "清除全部标注").click()
  await expect.poll(async () => (await inkScene(peer)).strokes).toEqual([plain])
  expect(polygons(await scene(peer))[0].meta).toEqual(selected(original).meta)
  await peer.keyboard.press("Control+z")
  await expect.poll(async () => (await inkScene(peer)).strokes).toEqual([plain, theirs])
  await peer.close()
})

test("Annotations keep distinct owners and undoable deletions when two editors exchange scenes", async ({ page, context }) => {
  const peer = await context.newPage()
  await open(peer)
  await annotate(page)
  await annotate(peer)
  // Relay the latest native scene at deterministic points in this test only.
  // No accounts, shared extension state, backend or transport assumptions.
  async function relay(source: Page, target: Page) {
    const elements = await source.evaluate(() => (window as TestWindow).__draw!.getSceneElementsIncludingDeleted())
    await target.evaluate(elements => {
      ;(window as TestWindow).__draw!.updateScene({ elements, captureUpdate: "NEVER" })
    }, elements)
  }
  await page.mouse.move(480, 400)
  await page.mouse.down()
  await page.mouse.move(630, 480, { steps: 8 })
  await relay(page, peer)
  const [partial] = (await inkScene(peer)).strokes
  expect(partial.meta.kind).toBe("annotation")
  await page.mouse.move(750, 480, { steps: 8 })
  await page.mouse.up()
  await relay(page, peer)
  const [first] = (await inkScene(peer)).strokes
  expect(first.points).toBeGreaterThan(partial.points)
  expect(first.meta.owner).toEqual(partial.meta.owner)
  await expect(button(peer, "清除我的标注")).toBeDisabled()
  await mark(peer, 500)
  const second = (await inkScene(peer)).strokes[1]
  await relay(peer, page)
  await button(page, "清除我的标注").click()
  await relay(page, peer)
  expect((await inkScene(peer)).strokes).toEqual([second])
  await page.keyboard.press("Control+z")
  await relay(page, peer)
  expect((await inkScene(peer)).strokes).toEqual([first, second])
  await button(peer, "清除标注").click()
  await button(peer, "清除全部标注").click()
  await relay(peer, page)
  expect((await inkScene(page)).strokes).toEqual([])
  await peer.close()
})

test("Annotations respect the sidebar, Escape, native tool changes and read-only transitions", async ({ page }) => {
  await page.goto("/?floating=0&e2e=1")
  await ready(page)
  const { style } = await inkScene(page)
  await annotate(page)
  await button(page, "荧光笔").click()
  await page.keyboard.press("Escape")
  await expect(palette(page)).toBeHidden()
  expect((await inkScene(page)).style).toEqual(style)
  await annotate(page)
  await page.keyboard.press("r")
  await expect(palette(page)).toBeHidden()
  expect(await inkScene(page)).toMatchObject({ tool: "rectangle", style })
  await annotate(page)
  await button(page, "只读").click()
  await expect(palette(page)).toBeHidden()
  await button(page, "退出只读").click()
  await expect(palette(page)).toBeHidden()
  expect((await inkScene(page)).style).toEqual(style)
  await page.mouse.click(470, 410)
  await page.keyboard.press("p")
  await mark(page, 440)
  expect((await inkScene(page)).strokes[0].meta).toBeUndefined()
})

async function hoverRadar(page: Page, point: Point) {
  await page.mouse.move(point.x, point.y)
  await expect(placementLabel(page)).toHaveCount(0)
  await expect(radarGhost(page)).toBeHidden()
  await expect.poll(() => page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, point))
    .toBe("crosshair")
}

async function checkRadarGhost(page: Page, x: number, y: number, width: number, height: number) {
  await expect(radarGhost(page)).toBeVisible()
  await expect(radarGhost(page)).toHaveCSS("pointer-events", "none")
  await expect(placementLabel(page)).toHaveCount(0)
  await expect(batch(page)).toHaveCount(0)
  await expect(handles(page)).toHaveCount(0)
  await expect.poll(async () => {
    const box = (await radarGhost(page).boundingBox())!
    return Math.max(Math.abs(box.x - x), Math.abs(box.y - y), Math.abs(box.width - width), Math.abs(box.height - height))
  }).toBeLessThan(1)
}

async function checkRadarPreview(page: Page) {
  const ghost = radarGhost(page)
  await expect(ghost).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  const labels = ghost.locator("svg text")
  await expect(labels).toHaveCount(12)
  await expect(ghost.locator(".xee-sizing")).toHaveCSS("opacity", "0")
  await expect(ghost.locator(".xee-draft")).toHaveCSS("opacity", "1")
  expect(await labels.allTextContents()).toEqual(expect.arrayContaining([
    "维度1", "维度2", "维度3", "维度4", "维度5", "维度6", "90", "80", "65", "85", "70", "55",
  ]))
  await expect(ghost.locator("svg path").first()).toBeVisible()
  await expect(ghost.locator("svg > rect[fill]:not([fill=none]):not([fill=transparent])")).toHaveCount(0)
  await expect(page.locator(".xee-preview")).toHaveCount(0)
}

function checkPlacement(s: Scene, point: Point, rx: number, ry = rx) {
  const count = selected(s).meta!.config!.dims.length
  for (let i = 0; i < count; i++) {
    const [c, e] = member(s, "axis", i).points
    expect(view(s, c).x).toBeCloseTo(point.x, 1)
    expect(view(s, c).y).toBeCloseTo(point.y, 1)
    expect(e.x - c.x).toBeCloseTo(rx * Math.sin(2 * Math.PI * i / count), 1)
    expect(e.y - c.y).toBeCloseTo(-ry * Math.cos(2 * Math.PI * i / count), 1)
  }
}

async function checkChartFonts(page: Page, count: number, size: number) {
  await expect.poll(async () => {
    const s = await scene(page)
    return s.elements.filter(e => e.group === selected(s)?.group && e.type === "text").map(e => e.fontSize)
  }).toEqual(Array(2 * count).fill(size))
}

test("Radar placement ignores clicks, then creates one selected chart on the next drag", async ({ page }) => {
  const point = { x: 570, y: 332 }
  const before = await allRecords(page)
  await armChart(page)
  expect(await allRecords(page)).toEqual(before)
  await hoverRadar(page, point)
  expect(await allRecords(page)).toEqual(before)
  await page.mouse.down()
  await expect(radarGhost(page)).toBeHidden()
  expect(await allRecords(page)).toEqual(before)
  await page.mouse.up()
  await expect.poll(() => activeTool(page)).toBe("custom")
  await expect(batch(page)).toHaveCount(0)
  await expect(handles(page)).toHaveCount(0)
  expect(await allRecords(page)).toEqual(before)
  await drag(page, { x: 406, y: 168 }, { x: 734, y: 496 })
  await checkNewChart(page)
  checkPlacement(await scene(page), point, 164)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements).toHaveLength(0)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(6)
  await expect(batch(page)).toHaveCount(0)
  checkPlacement(await scene(page), point, 164)
})

test("Radar placement drag uses opposite corners at zoom and preserves wide charts on reopen", async ({ page }) => {
  const point = { x: 445, y: 303 }
  const center = { x: point.x + 250, y: point.y + 124 }
  await page.mouse.move(515, 365)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -100)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeGreaterThan(1)
  const before = await allRecords(page)
  await armChart(page)
  await hoverRadar(page, point)
  await page.mouse.down()
  await page.mouse.move(point.x + 500, point.y + 248, { steps: 8 })
  await checkRadarGhost(page, point.x, point.y, 500, 248)
  await checkRadarPreview(page)
  expect(await allRecords(page)).toEqual(before)
  await page.mouse.up()
  await checkNewChart(page)
  const s = await scene(page)
  expect(polygons(s)).toHaveLength(1)
  const rx = 250 / s.zoom, ry = 124 / s.zoom
  checkPlacement(s, center, rx, ry)
  await checkChartFonts(page, 6, 20)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await page.getByRole("region", { name: "选定形状操作" }).getByTitle("大", { exact: true }).click()
  await checkChartFonts(page, 6, 28)
  await commitLines(page, ["A 90", "B 50", "C 100", "D 20"])
  checkPlacement(await scene(page), center, rx, ry)
  await checkChartFonts(page, 4, 28)
  await loadFile(page, await exportFile(page))
  const reopened = await scene(page)
  const originalCenter = member(s, "axis", 0).points[0]
  const target = view(reopened, originalCenter)
  await page.mouse.click(target.x, target.y)
  await expect(handles(page)).toHaveCount(4)
  checkPlacement(await scene(page), target, rx, ry)
  await checkVertex(page, 1, 50)
  await dragVertex(page, 0, 60)
  await checkVertex(page, 0, 60)
  await checkChartFonts(page, 4, 28)
})

test("Radar placement updates a reverse drag on Shift press and release without pointer movement", async ({ page }) => {
  await armChart(page)
  await hoverRadar(page, { x: 890, y: 645 })
  await page.mouse.down()
  await page.mouse.move(690, 285, { steps: 6 })
  await checkRadarGhost(page, 690, 285, 200, 360)
  await page.keyboard.down("Shift")
  await checkRadarGhost(page, 530, 285, 360, 360)
  await page.keyboard.up("Shift")
  await checkRadarGhost(page, 690, 285, 200, 360)
  await page.keyboard.down("Shift")
  await checkRadarGhost(page, 530, 285, 360, 360)
  await checkRadarPreview(page)
  expect(await allRecords(page)).toHaveLength(0)
  await page.mouse.up()
  await page.keyboard.up("Shift")
  await checkNewChart(page)
  checkPlacement(await scene(page), { x: 710, y: 465 }, 180)
  await checkChartFonts(page, 6, 20)
})

test("Radar placement previews a tiny outline then a transparent native chart without clamping the drag", async ({ page }) => {
  await armChart(page)
  await hoverRadar(page, { x: 510, y: 545 })
  await page.mouse.down()
  await page.mouse.move(516, 541)
  await checkRadarGhost(page, 510, 541, 6, 4)
  await expect(radarGhost(page).locator(".xee-sizing")).toHaveCSS("opacity", "1")
  await expect(radarGhost(page).locator(".xee-sizing")).toHaveCSS("outline-width", "1px")
  await expect(radarGhost(page).locator("svg text")).toHaveCount(0)
  expect(await allRecords(page)).toHaveLength(0)
  await page.mouse.move(670, 445)
  await checkRadarGhost(page, 510, 445, 160, 100)
  await checkRadarPreview(page)
  expect(await allRecords(page)).toHaveLength(0)
  await page.mouse.up()
  await checkNewChart(page)
  checkPlacement(await scene(page), { x: 590, y: 495 }, 80, 50)
  await checkChartFonts(page, 6, 20)
})

test("Twelve rows stay clear of a flat grid at native font sizes", async ({ page }) => {
  await armChart(page)
  await drag(page, { x: 420, y: 355 }, { x: 980, y: 495 })
  await checkNewChart(page)
  const input = await editData(page)
  await input.fill(Array.from({ length: 12 }, (_, i) => "维度" + (i + 1) + " " + (35 + 5 * i)).join("\n"))
  await input.press("Control+Enter")
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  for (const [title, size] of [["中", 20], ["加大", 36], ["小", 16], ["大", 28]] as const) {
    if (size !== 20) await inspector.getByTitle(title, { exact: true }).click()
    await checkChartFonts(page, 12, size)
    await expect(handles(page)).toHaveCount(12)
    await expect.poll(async () => {
      const s = await scene(page)
      const c = member(s, "axis", 0).points[0]
      const texts = s.elements.filter(e => e.type === "text")
      const overlaps = texts.filter((e, i) => {
        const dx = Math.max(0, e.x - c.x, c.x - e.x - e.width)
        const dy = Math.max(0, e.y - c.y, c.y - e.y - e.height)
        if (Math.hypot(dx / 280, dy / 70) < 1 - 1e-6) return true
        return texts.slice(i + 1).some(t => e.x < t.x + t.width && e.x + e.width > t.x &&
          e.y < t.y + t.height - 0.01 && e.y + e.height > t.y + 0.01)
      })
      return overlaps.map(e => e.text)
    }).toEqual([])
  }
  await inspector.getByTitle("圆润", { exact: true }).click()
  await expect.poll(async () => member(await scene(page), "ring", 3).type).toBe("ellipse")
  const s = await scene(page)
  expect(member(s, "ring", 3).width).toBeCloseTo(560, 6)
  expect(member(s, "ring", 3).height).toBeCloseTo(140, 6)
  for (const e of s.elements.filter(e => e.meta?.role === "marker")) expect(e.width).toBeCloseTo(e.height)
  await page.mouse.click(330, 730)
  await page.mouse.click(932, 438)
  await expect(handles(page)).toHaveCount(12)
})

test("Radar placement cancels on Escape or a native tool switch without leaving a chart", async ({ page }) => {
  await drawRectangle(page)
  const before = await allRecords(page)
  const point = { x: 790, y: 450 }
  for (const [key, tool] of [["Escape", "selection"], ["r", "rectangle"]] as const) {
    await armChart(page)
    await hoverRadar(page, point)
    await page.keyboard.press(key)
    await expect.poll(() => activeTool(page)).toBe(tool)
    await page.mouse.move(point.x + 50, point.y)
    await expect(placementLabel(page)).toBeHidden()
    await expect(radarGhost(page)).toBeHidden()
    await expect(batch(page)).toHaveCount(0)
    expect(await allRecords(page)).toEqual(before)
  }
  await drag(page, point, { x: 960, y: 590 })
  await expect.poll(async () => (await scene(page)).elements.map(e => e.type)).toEqual(["rectangle", "rectangle"])
})

test("Pan before placing a radar and cancel mid-drag without inserting anything", async ({ page }) => {
  const point = { x: 620, y: 414 }
  const before = await scene(page)
  await armChart(page)
  await hoverRadar(page, point)
  await page.keyboard.down("Space")
  await expect(placementLabel(page)).toBeHidden()
  await drag(page, point, { x: 720, y: 474 })
  await page.keyboard.up("Space")
  await expect.poll(async () => (await scene(page)).scrollX).not.toBe(before.scrollX)
  await hoverRadar(page, point)
  await page.mouse.down()
  await page.mouse.move(750, 530, { steps: 5 })
  await expect(radarGhost(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expect.poll(() => activeTool(page)).toBe("selection")
  await expect(radarGhost(page)).toBeHidden()
  await expect(placementLabel(page)).toBeHidden()
  expect(await allRecords(page)).toHaveLength(0)
})

test("Double-click a new chart to paste data and keep its editor closed on redo", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const text = "测试 A\t0\n测试 B\t77\n测试 C\t100"
  const initial = await insert(page)
  // Use the empty area so selecting a line does not add a native history step.
  const input = await editData(page, "维度文本", { x: 125, y: -35 })
  await expect(input).toHaveValue(radarRows(initial).join("\n"))
  expect(await input.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]))
    .toEqual([0, (await input.inputValue()).length])
  await page.evaluate(text => navigator.clipboard.writeText(text), text)
  await page.keyboard.press("Control+v")
  await expect(input).toHaveValue(text)
  await page.keyboard.press("Control+Enter")
  await expect(handles(page)).toHaveCount(3)
  const expected = ["测试 A 0", "测试 B 77", "测试 C 100"]
  expect(await chartRows(page)).toEqual(expected)
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(6)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => polygons(await scene(page))).toHaveLength(0)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(6)
  await expect(input).toHaveCount(0)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(3)
  await expect(input).toHaveCount(0)
  expect(await chartRows(page)).toEqual(expected)
})

test("Insert a six-axis chart and undo a vertex drag", async ({ page }) => {
  const initial = await insert(page)
  expect(selected(initial).meta!.config!.dims.map(d => d.value)).toEqual([90, 80, 65, 85, 70, 55])
  await checkVertex(page, 1, 80)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  // A tap inside the hit target, 8 px off the axis point, must not edit or push history.
  const beforeTap = await allRecords(page)
  const top = view(initial, selected(initial).points[0])
  await page.mouse.click(top.x, top.y + 8)
  await checkVertex(page, 0, 90)
  expect(await allRecords(page)).toEqual(beforeTap)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await page.keyboard.press("Control+Shift+z")
  await checkVertex(page, 1, 50)
  for (const cancel of ["Escape", "pointercancel"] as const) {
    await dragVertex(page, 1, 35, cancel)
    await checkVertex(page, 1, 50)
    await expect(handle(page, 1)).toHaveAccessibleName("维度2 50")
  }
  await page.mouse.click(310, 690)
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toBeHidden()
})

test("Pan, zoom, move and resize charts with three to twelve axes", async ({ page }) => {
  const initial = await insert(page)
  await page.keyboard.down("Space")
  await drag(page, { x: 320, y: 650 }, { x: 260, y: 675 })
  await page.keyboard.up("Space")
  await expect.poll(async () => (await scene(page)).scrollX).not.toBe(initial.scrollX)
  await page.mouse.move(720, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -50)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).not.toBe(initial.zoom)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await moveGroup(page, -77, -32)
  await dragVertex(page, 1, 63)
  await checkVertex(page, 1, 63)

  const before = await scene(page)
  const group = before.elements.filter(e => e.group === selected(before).group)
  const corner = view(before, {
    x: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.x) : [e.x + e.width])),
    y: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.y) : [e.y + e.height])),
  })
  await page.keyboard.down("Shift")
  await drag(page, { x: corner.x + 4, y: corner.y + 4 }, { x: corner.x + 68, y: corner.y + 68 })
  await page.keyboard.up("Shift")
  await expect.poll(async () => selected(await scene(page))?.width).toBeGreaterThan(selected(before).width)
  await expect(handle(page)).toBeVisible()
  await dragVertex(page, 0, 114)
  await checkVertex(page, 0, 100)
  for (const i of [0, 1]) {
    await dragVertex(page, i, -15)
    await checkVertex(page, i, 0)
  }
  const lines = await chartRows(page)
  await editData(page)
  await expect(button(page, "应用")).toHaveCount(0)
  lines[0] = "准确率 75"
  lines[1] = "中文维度名称 45"
  await batch(page).fill(lines.join("\n"))
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toHaveValue(lines.join("\n"))
  await checkRadarDraft(page, lines.join("\n"), selected(initial).group)
  await batch(page).press("Control+Enter")
  await checkVertex(page, 0, 75)
  await checkVertex(page, 1, 45)
  for (const i of [5, 4, 3]) await commitLines(page, lines.slice(0, i))
  await expect(handles(page)).toHaveCount(3)
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(4)
  expect((await chartRows(page))[3]).toBe("维度4 85")
  await checkVertex(page, 3, 85)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(3)
  expect(await chartRows(page)).toHaveLength(3)
  await checkVertex(page, 0, 75)
  await checkVertex(page, 1, 45)
  const triangle = await scene(page)
  expect(member(triangle, "label", 1).text.replace(/\s/g, "")).toBe("中文维度名称")
  expect(selected(triangle).meta!.config!.dims).toHaveLength(3)
  expect(triangle.elements).toHaveLength(4 + 1 + 4 * 3) // rings, polygon, axis/marker/label/value per dimension
  for (const el of triangle.elements) {
    expect(el.selected && el.group === selected(triangle).group).toBe(true)
    if (el.type === "text") expect(el.text.trim()).not.toBe("")
    else if (el.meta?.role === "marker") expect(el.type).toBe("ellipse")
    else expect(el.points).toHaveLength(el.meta?.role === "axis" ? 2 : 4)
  }
  const input = await editData(page)
  await input.fill("准确率 75\n中文维度名称 45")
  await input.press("Control+Enter")
  await expect(page.getByRole("alert")).toContainText("至少")
  await input.press("Escape")
  const full = [...lines.slice(0, 3), ...Array.from({ length: 9 }, (_, i) => "维度 " + (i + 4) + " 50")]
  await commitLines(page, full)
  await expect(handles(page)).toHaveCount(12)
  await dragVertex(page, 11, 90)
  await checkVertex(page, 11, 90)
  expect((await chartRows(page))[11]).toBe("维度 12 90")
  await editData(page)
  await batch(page).press("Control+a")
  await batch(page).press("Backspace")
  await expect(batch(page)).toHaveValue("")
  await expect(handles(page)).toHaveCount(0)
  await batch(page).press("Escape")
  await expect(batch(page)).toHaveCount(0)
  await expect(handles(page)).toHaveCount(12)
  await checkVertex(page, 1, 45)
  const topLabel = labelCenter(await scene(page), 0)
  await page.mouse.click(290, 780)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(topLabel.x, topLabel.y)
  await expect(batch(page)).toHaveCount(0)
  const twelve = await chartRows(page)
  expect(twelve[1]).toBe("中文维度名称 45")
  await commitLines(page, [twelve[1], twelve[0], ...twelve.slice(2)])
  await checkVertex(page, 0, 45)
  await expect.poll(async () => selected(await scene(page))?.meta?.config).toMatchObject({
    levels: 4, showValues: true,
  })
  const styled = await scene(page)
  expect(member(styled, "label", 0).text).toBe("中文维度名称")
  expect(styled.elements.filter(el => el.meta?.role === "ring")).toHaveLength(4)
  expect(styled.elements.filter(el => el.meta?.role === "value")).toHaveLength(12)
  await expect(batch(page)).toHaveCount(0)
})

test("Copy, ungroup, undo and isolate unrelated selections", async ({ page, context }) => {
  const original = selected(await insert(page))
  await page.keyboard.press("Control+d")
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect(handle(page)).toBeVisible()
  const copy = selected(await scene(page))
  expect(copy.group).not.toBe(original.group)
  // Keep the copy's top text clear of the original chart's upper-left label.
  await moveGroup(page, -225, -70)
  await dragVertex(page, 1, 40)
  await checkVertex(page, 1, 40)
  const s = await scene(page)
  expect(polygons(s).find(e => e.id === original.id)?.meta).toEqual(original.meta)

  const label = member(s, "label", 0)
  const from = labelCenter(s, 0)
  await page.keyboard.press("Control+Shift+g")
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toBeHidden()
  await page.mouse.click(290, 780)
  await drag(page, from, { x: from.x - 45, y: from.y - 35 })
  const moved = await scene(page)
  expect(moved.elements.find(el => el.id === label.id)?.x).toBeCloseTo(label.x - 45, 0)
  expect(polygons(moved).find(el => el.id === copy.id)?.x).toBe(selected(s).x)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.find(el => el.id === label.id)?.x).toBe(label.x)
  await page.keyboard.press("Control+z")
  // Excalidraw can record the blank click between ungrouping and moving the text
  // as a selection-only change. In that case the loose items are selected again.
  await expect.poll(async () => polygons(await scene(page)).find(el => el.id === copy.id)?.selected).toBe(true)
  const reselected = await scene(page)
  if (!selected(reselected).group) {
    expect(reselected.elements.filter(e => e.selected)).toHaveLength(s.elements.filter(e => e.selected).length)
    await page.keyboard.press("Control+z")
  }
  await expect.poll(async () => polygons(await scene(page)).find(el => el.id === copy.id)?.group).toBe(copy.group)
  await page.mouse.click(290, 780)
  await page.mouse.click(from.x, from.y)
  await expect(handle(page)).toBeVisible()
  await checkVertex(page, 1, 40)

  await button(page, "只读").click()
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toBeHidden()
  await expect(tools(page)).toBeHidden()
  await button(page, "退出只读").click()
  await page.keyboard.press("Control+a")
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toBeHidden()

  const file = await exportFile(page)
  for (const scenario of ["普通分组", "损坏配置", "未知版本"]) {
    await test.step(scenario, async () => {
      const doc = JSON.parse(file.toString("utf8"))
      for (const el of doc.elements) {
        const m = el.customData?.excalidrawExtensions
        if (!m) continue
        if (scenario === "普通分组") delete el.customData.excalidrawExtensions
        else if (scenario === "损坏配置" && m.role === "polygon") m.config.dims[0].value = 101
        else if (scenario === "未知版本") m.schemaVersion = 99
      }
      const fresh = await context.newPage()
      await open(fresh)
      await loadFile(fresh, Buffer.from(JSON.stringify(doc)))
      await expect.poll(async () => (await scene(fresh)).elements.length).toBe(s.elements.length)
      const restored = await scene(fresh)
      const text = restored.elements.find(e => e.id === label.id)!
      const position = view(restored, { x: text.x + text.width / 2, y: text.y + text.height / 2 })
      await fresh.mouse.click(position.x, position.y)
      await expect.poll(async () => (await scene(fresh)).elements.filter(e => e.selected).length).toBeGreaterThan(1)
      await expect(handles(fresh)).toHaveCount(0)
      await expect(batch(fresh)).toBeHidden()
      await fresh.close()
    })
  }
})

async function drawRectangle(page: Page) {
  await page.mouse.click(320, 610)
  await page.keyboard.press("r")
  await drag(page, { x: 290, y: 700 }, { x: 375, y: 770 })
  await page.keyboard.press("Escape")
  const rectangle = (await scene(page)).elements.find(el => el.type === "rectangle")
  expect(rectangle).toBeDefined()
  return rectangle!
}

test("Restore drawings across reloads, file imports and plain canvases", async ({ page, browser, baseURL }) => {
  const rectangle = await drawRectangle(page)
  await insert(page)
  await moveGroup(page, -230, 0)
  await insert(page)
  await moveGroup(page, 185, 0)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  const saved = await scene(page)
  const file = await exportFile(page)
  expect(JSON.parse(file.toString("utf8")).type).toBe("excalidraw")
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  const refreshed = await scene(page)
  await page.mouse.click(300, 590)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await button(page, "重新打开").click()
  await ready(page, refreshed.id)
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect.poll(async () => (await scene(page)).elements.find(e => e.id === rectangle.id)?.x).toBe(rectangle.x)

  // Isolated contexts have no local data from the exporting page.
  for (const plain of [false, true]) {
    const fresh = await browser.newPage({ baseURL, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
    await fresh.route("**/*", route =>
      new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
    await open(fresh, plain)
    expect((await scene(fresh)).elements).toHaveLength(0)
    await loadFile(fresh, file)
    await expect.poll(async () => (await scene(fresh)).elements.length).toBe(saved.elements.length)
    const restored = await scene(fresh)
    const native = (s: Scene) => s.elements.map(({ id, type, text, points, group }) => ({ id, type, text, points, group }))
    expect(native(restored)).toEqual(native(saved))
    const label = member(saved, "label", 0)
    const from = view(restored, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
    await fresh.mouse.click(from.x, from.y)
    await expect.poll(async () => selected(await scene(fresh))?.id).toBe(selected(saved).id)
    if (plain) {
      await expect(tools(fresh)).toHaveCount(0)
      await expect(handles(fresh)).toHaveCount(0)
      await expect(batch(fresh)).toBeHidden()
    } else {
      await expect(handle(fresh)).toBeVisible()
      await expect(handle(fresh, 1)).toHaveAccessibleName("维度2 50")
      await dragVertex(fresh, 1, 35)
      await checkVertex(fresh, 1, 35)
      expect(polygons(await scene(fresh)).map(el => el.meta!.config!.dims[1].value)).toEqual([80, 35])
    }
    await fresh.close()
  }
})

// Simulate independent updates through the same public API available to an embedding app.
// The "NEVER" action keeps them out of the user's local undo stack.
type RemotePatch = {
  isDeleted?: boolean; x?: number; locked?: boolean; angle?: number; annotate?: boolean
}

async function remoteUpdate(page: Page, ids: string[], patch: RemotePatch) {
  await page.evaluate(({ ids, patch }) => {
    const api = (window as TestWindow).__draw!
    const { annotate, angle, ...changes } = patch
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map(el => ids.includes(el.id) ? {
        ...el, ...changes,
        angle: (angle ?? el.angle) as typeof el.angle,
        customData: annotate ? { ...el.customData, thirdParty: { note: el.id } } : el.customData,
        version: el.version + 1, versionNonce: el.versionNonce + 1,
      } : el),
      captureUpdate: "NEVER",
    })
  }, { ids, patch })
}

function allRecords(page: Page) {
  return page.evaluate(() => (window as TestWindow).__draw!.getSceneElementsIncludingDeleted())
}

// Replacing the temporary text with the native group advances version stamps.
// Compare the full original IDs, z-order, geometry, style and metadata on cancel.
async function restoredRecords(page: Page) {
  return (await allRecords(page)).map(({ version, versionNonce, updated, ...element }) => element)
}

test("Cancel a drag if its target changes or disappears", async ({ page }) => {
  const initial = await insert(page)
  const id = selected(initial).id
  await startVertexDrag(page, 1, 45)
  await expect(handle(page, 1)).toHaveAccessibleName("维度2 45")
  await remoteUpdate(page, [id], { annotate: true })
  await expect(handle(page, 1)).toHaveAccessibleName("维度2 80")
  await page.mouse.up()
  await checkVertex(page, 1, 80)
  expect((await allRecords(page)).find(el => el.id === id)?.customData?.thirdParty).toEqual({ note: id })

  await startVertexDrag(page, 1, 60)
  await expect(handle(page, 1)).toHaveAccessibleName("维度2 60")
  await remoteUpdate(page, initial.elements.map(el => el.id), { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.up()
  expect((await scene(page)).elements).toHaveLength(0)
  const records = await allRecords(page)
  expect(records).toHaveLength(initial.elements.length)
  expect(records.every(el => el.isDeleted)).toBe(true)
})

test("Preserve concurrent changes, deleted elements and stacking order", async ({ page }) => {
  const rectangle = await drawRectangle(page)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+d")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(2)
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(1)
  const s = await insert(page)
  const annotated = [selected(s).id, member(s, "value", 1).id, member(s, "marker", 1).id]
  await remoteUpdate(page, annotated, { annotate: true })
  const before = await allRecords(page)
  const tombstone = before.find(el => el.isDeleted)
  expect(tombstone).toBeDefined()
  await startVertexDrag(page, 1, 50)
  await expect(handle(page, 1)).toHaveAccessibleName("维度2 50")
  await remoteUpdate(page, [rectangle.id], { x: 380 })
  await page.mouse.up()
  await checkVertex(page, 1, 50)
  const after = await allRecords(page)
  expect(after.find(e => e.id === rectangle.id)?.x).toBe(380)
  expect(after.find(e => e.id === tombstone!.id)).toEqual(tombstone)
  expect(after.map(e => [e.id, e.index])).toEqual(before.map(e => [e.id, e.index]))
  for (const id of annotated) {
    const e = after.find(el => el.id === id)!
    expect(e.customData?.thirdParty).toEqual({ note: id })
    expect(e.version).toBeGreaterThan(before.find(el => el.id === id)!.version)
  }
  const unchanged = before.filter(e => !annotated.includes(e.id) && e.id !== rectangle.id)
  expect(after.filter(e => !annotated.includes(e.id) && e.id !== rectangle.id)).toEqual(unchanged)
})

test("Protect locked, rotated, incomplete and partially edited groups", async ({ page }) => {
  const s = await insert(page)
  const id = selected(s).id
  const enterGroup = (group: string | null) => page.evaluate(editingGroupId => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ appState: { editingGroupId }, captureUpdate: "NEVER" })
  }, group)
  await enterGroup(selected(s).group)
  await expect(handles(page)).toHaveCount(0)
  await tools(page).click()
  await button(page, "雷达图").click()
  await expect(page.getByText("请先退出组内编辑，再插入图形")).toBeVisible()
  expect(polygons(await scene(page))).toHaveLength(1)
  await enterGroup(null)
  await expect(handles(page)).toHaveCount(6)
  for (const patch of [{ locked: true }, { angle: Math.PI / 6 }]) {
    await remoteUpdate(page, [id], patch)
    await expect(handles(page)).toHaveCount(0)
    await expect(batch(page)).toBeHidden()
    expect((await allRecords(page)).find(el => el.id === id)).toMatchObject(patch)
    await remoteUpdate(page, [id], { locked: false, angle: 0 })
    await expect(handles(page)).toHaveCount(6)
  }
  await remoteUpdate(page, [member(s, "axis", 2).id], { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  expect((await scene(page)).elements).toHaveLength(s.elements.length - 1)
  expect(polygons(await scene(page))).toEqual(polygons(s))
})

test("Open the sample in a compact viewport", async ({ page }) => {
  await page.setViewportSize({ width: 651, height: 523 })
  await page.goto("/?sample=1&e2e=1")
  await ready(page)
  await expect.poll(async () => {
    const s = await scene(page)
    return s.elements.filter(e => e.type === "text" &&
      view(s, e).y > 65 && view(s, { x: e.x, y: e.y + e.height }).y < 455).length
  }).toBe(12)
  const s = await scene(page)
  const label = s.elements.find(e => e.text === "准确率")!
  const target = view(s, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
  await page.mouse.click(target.x, target.y)
  await expect(handles(page)).toHaveCount(6)
  await expect(batch(page)).toHaveCount(0)
  const input = await editData(page)
  await expect(input).toBeInViewport({ ratio: 1 })
  await input.press("Escape")
  await expect(input).toHaveCount(0)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
})

test("Save the current in-chart edit and restore it on reload", async ({ page }) => {
  const original = selected(await insert(page))
  const reloadAndSelect = async () => {
    await page.reload()
    await ready(page)
    const restored = await scene(page)
    const label = restored.elements.find(el => el.meta?.role === "label" && el.meta.index === 0)!
    const p = view(restored, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
    await page.mouse.click(p.x, p.y)
    await expect(handles(page)).toHaveCount(6)
    await expect(batch(page)).toHaveCount(0)
    expect(selected(await scene(page)).id).toBe(original.id)
  }
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  expect((await chartRows(page))[1]).toBe("维度2 50")
  await button(page, "本地保存").click()
  await reloadAndSelect()
  await checkVertex(page, 1, 50)

  const input = await editData(page)
  await input.fill((await input.inputValue()).replace("维度2 50", "响应时间 37"))
  // Saving must finish the in-chart editor before the demo serializes the scene.
  await button(page, "本地保存").click()
  await reloadAndSelect()
  await checkVertex(page, 1, 37)
  const saved = await scene(page)
  expect(member(saved, "label", 1).text).toBe("响应时间")
  expect(selected(saved).meta!.config!.dims[1]).toEqual({ name: "响应时间", value: 37 })

  await dragVertex(page, 1, 72)
  await checkVertex(page, 1, 72)
  expect((await chartRows(page))[1]).toBe("响应时间 72")
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 37)
})

test("Keep initial dimensions independent of viewport and zoom", async ({ page }) => {
  function checkSize(s: Scene) {
    const members = s.elements.filter(el => el.group === selected(s).group)
    const axes = members.filter(el => el.meta?.role === "axis")
    expect(axes).toHaveLength(6)
    for (const { points: [c, e] } of axes) {
      // At fractional zoom Edge rounds the dispatched pointer coordinates.
      expect(Math.hypot(e.x - c.x, e.y - c.y)).toBeCloseTo(164, 3)
      expect(view(s, c).x).toBeCloseTo(s.offsetLeft + s.width / 2, 1)
      expect(view(s, c).y).toBeCloseTo(s.offsetTop + s.height / 2, 1)
    }
    const texts = members.filter(el => el.type === "text")
    expect(texts).toHaveLength(12)
    expect(texts.every(el => el.fontSize === 20)).toBe(true)
  }

  const initial = await insert(page)
  checkSize(initial)
  await page.mouse.move(400, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, 125)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeLessThan(initial.zoom)
  const zoomed = await insert(page)
  expect(zoomed.zoom).toBeLessThan(initial.zoom)
  checkSize(zoomed)

  await page.setViewportSize({ width: 651, height: 523 })
  await expect.poll(async () => (await scene(page)).width).toBe(651)
  const compact = await insert(page)
  expect(compact.height).toBe(523)
  checkSize(compact)
})

test.describe("Gallery", () => {
  test.use({ deviceScaleFactor: 2 })
  test("Match canvas dimensions on high-density displays", async ({ page }) => {
    await loadFile(page, await readFile("examples/metrics.excalidraw"))
    await expect(page.locator(".xee-math-layer, .xee-scene-slice")).toHaveCount(0)
    const checkScale = async (selector: string) => {
      const layers = page.locator(selector)
      await expect.poll(() => layers.evaluateAll(nodes => nodes.length > 0 && nodes.every(node => {
        const svg = node as SVGSVGElement
        return Math.abs(svg.width.baseVal.value - svg.viewBox.baseVal.width) < 0.1 &&
          Math.abs(svg.height.baseVal.value - svg.viewBox.baseVal.height) < 0.1
      }))).toBe(true)
    }

    const s = await scene(page)
    for (const note of markdown(s)) {
      const svg = await inspectSvg(page, note)
      expect(svg.width / svg.height).toBeCloseTo(note.width / note.height, 2)
    }
    const axis = s.elements.find(e => e.meta?.role === "axis" && e.meta.index === 0)!
    const p = view(s, axis.points[0])
    await page.mouse.click(p.x, p.y)
    await expect(handles(page)).toHaveCount(6)
    await startVertexDrag(page, 1, 65)
    await checkScale(".xee-preview svg")
    await page.mouse.up()
    await checkVertex(page, 1, 65)
  })
})

test("Keep radar labels as literal native text across edits, font changes and reopening", async ({ page }) => {
  await insert(page)
  const lines = await chartRows(page)
  lines[0] = "$F_1$ 90"
  lines[1] = "精度 $P$ 80"
  lines[3] = "$\\frac{TP}{TP+FN}$ 85"
  await editData(page)
  await batch(page).fill(lines.join("\n"))
  await expect(page.locator(".xee-preview")).toHaveCount(0)
  await batch(page).press("Control+Enter")
  const labels = page.locator(".xee-math-layer")
  await expect(labels).toHaveCount(0)
  async function checkLayout() {
    const s = await scene(page)
    for (const i of [0, 1, 3]) {
      const label = member(s, "label", i), value = member(s, "value", i)
      expect(label.text + " " + value.text).toBe(lines[i])
      expect(value.x - label.x - label.width).toBeCloseTo(7)
      expect(label.type).toBe("text")
      expect(label.width).toBeGreaterThan(0)
    }
  }
  await checkLayout()
  await startVertexDrag(page, 2, 40)
  await expect(page.locator(".xee-preview .xee-equation")).toHaveCount(0)
  await page.mouse.up()
  await checkVertex(page, 2, 40)
  const point = labelCenter(await scene(page), 0)
  await page.mouse.click(point.x, point.y)
  const input = page.getByLabel("原位修改名称 1", { exact: true })
  await expect(input).toHaveValue("$F_1$")
  await input.fill("$\\alpha$")
  await input.press("Enter")
  lines[0] = "$\\alpha$ 90"
  await expect(handle(page)).toHaveAccessibleName(lines[0])
  await checkLayout()
  await page.getByRole("region", { name: "选定形状操作" }).getByTitle("大", { exact: true }).click()
  await expect.poll(async () => member(await scene(page), "label", 0).fontSize).toBe(28)
  await checkLayout()
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect(labels).toHaveCount(0)
  const saved = await scene(page)
  const axis = saved.elements.find(e => e.meta?.role === "axis" && e.meta.index === 0)!
  const p = view(saved, axis.points[0])
  await page.mouse.click(p.x, p.y)
  await expect(handles(page)).toHaveCount(6)
  await checkLayout()
})

test("Separate frame and data colors through undo and reload", async ({ page }) => {
  await insert(page)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  const pick = (name: string) => inspector.getByRole("button", { name, exact: true }).click()
  async function check(frame: string, ink: string, fill: string) {
    await expect.poll(async () => {
      const elements = (await allRecords(page)).filter(e => !e.isDeleted)
      if (!elements.length) return ["missing"]
      return elements.flatMap(e => {
        const { role, index } = e.customData!.excalidrawExtensions
        const guide = role === "axis" || (role === "ring" && index < 3)
        const data = ["polygon", "marker", "value"].includes(role)
        return e.strokeColor === (data ? ink : frame) && e.opacity === (guide ? 24 : 100) &&
          (role !== "marker" || (e.backgroundColor === ink && e.fillStyle === "solid")) &&
          (role !== "polygon" || e.backgroundColor === fill) &&
          (role !== "ring" || e.backgroundColor === "transparent") ? [] :
          [[role, index, e.strokeColor, e.opacity, e.backgroundColor]]
      })
    }).toEqual([])
  }
  await check("#343a40", "#1971c2", "#a5d8ff")
  await pick("#e03131")
  await check("#e03131", "#1971c2", "#a5d8ff")
  await page.keyboard.press("Control+z")
  await check("#343a40", "#1971c2", "#a5d8ff")
  await page.keyboard.press("Control+Shift+z")
  await check("#e03131", "#1971c2", "#a5d8ff")
  await pick("#b2f2bb")
  await check("#e03131", "#2f9e44", "#b2f2bb")
  await pick("#1971c2")
  await check("#1971c2", "#2f9e44", "#b2f2bb")
  await pick("transparent")
  await check("#1971c2", "#1971c2", "transparent")
  await page.keyboard.press("Control+z")
  await check("#1971c2", "#2f9e44", "#b2f2bb")
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await check("#1971c2", "#2f9e44", "#b2f2bb")
})

test("Preserve native styles during a drag", async ({ page }) => {
  const initial = await insert(page)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  // The native region has zero height. Its positioned controls are visible.
  await expect(inspector.getByRole("button", { name: "#e03131", exact: true })).toBeVisible()
  await expect(inspector.getByRole("button", { name: "交叉线条", exact: true })).toBeVisible()
  await expect(batch(page)).toHaveCount(0)
  await tools(page).click()
  const menu = page.locator(".xee-choices")
  await expect(menu.getByText(/颜色|填充|配色/)).toHaveCount(0)
  await expect(menu.getByLabel(/颜色|填充|配色/)).toHaveCount(0)
  await expect(menu.locator('input[type="color"]')).toHaveCount(0)
  await expect(menu.getByRole("combobox")).toHaveCount(0)
  await expect(levels(page)).toHaveCount(0)
  await expect(values(page)).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Read native element fields, not the toolbar's selected CSS classes. Excalidraw
  // writes some nominally line-only properties (including roundness) to text too.
  const readStyles = async () => (await allRecords(page)).filter(el => !el.isDeleted).map(el => ({
    id: el.id, type: el.type, role: el.customData!.excalidrawExtensions.role, strokeColor: el.strokeColor, backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle, strokeWidth: el.strokeWidth, strokeStyle: el.strokeStyle,
    roundness: el.roundness, roughness: el.roughness, seed: el.seed, opacity: el.opacity,
    ...(el.type === "text" ? {
      fontFamily: el.fontFamily, lineHeight: el.lineHeight, fontSize: el.fontSize, textAlign: el.textAlign,
    } : {}),
  }))
  const clickButton = (name: string) => () => inspector.getByRole("button", { name, exact: true }).click()
  const clickOption = (name: string) => () => inspector.getByTitle(name, { exact: true }).click()
  const change = async (name: string, action: () => Promise<void>, fields: object, textOnly = false) => {
    await test.step(name, async () => {
      const targets = (await readStyles()).filter(el => el.role !== "marker" && (!textOnly || el.type === "text"))
      await action()
      await expect.poll(async () => (await readStyles()).filter(el => el.role !== "marker" && (!textOnly || el.type === "text")))
        .toMatchObject(targets.map(el => ({ id: el.id, ...fields })))
      await expect(handles(page)).toHaveCount(6)
      await expect(batch(page)).toHaveCount(0)
    })
  }
  await clickButton("#e03131")()
  await expect.poll(async () => (await readStyles()).filter(e => ["axis", "ring", "label"].includes(e.role))
    .map(e => e.strokeColor)).toEqual(Array(16).fill("#e03131"))
  await test.step("原生背景仅填充数据区，网格保持透明", async () => {
    await clickButton("#b2f2bb")()
    const filled = initial.elements.filter(el => ["ring", "polygon"].includes(el.meta!.role))
    await expect.poll(async () => (await readStyles()).filter(style => filled.some(el => el.id === style.id)))
      .toMatchObject(filled.map(el => ({
        id: el.id, backgroundColor: el.meta!.role === "polygon" ? "#b2f2bb" : "transparent",
      })))
    await expect(handles(page)).toHaveCount(6)
  })
  await change("填充", clickButton("交叉线条"), { fillStyle: "cross-hatch" })
  await change("描边宽度", clickOption("粗"), { strokeWidth: 2 })
  await change("边框样式", clickOption("虚线"), { strokeStyle: "dashed" })
  await test.step("圆润只替换网格，保留描边、填充和直线能力图", async () => {
    await clickOption("圆润")()
    await expect.poll(async () => (await readStyles()).filter(e => e.type === "ellipse" && e.role === "ring")).toHaveLength(4)
    const styles = await readStyles()
    for (const ring of styles.filter(e => e.type === "ellipse" && e.role === "ring")) {
      expect(ring).toMatchObject({ strokeColor: "#e03131", backgroundColor: "transparent", strokeStyle: "dashed" })
    }
    expect(styles.find(e => e.id === selected(initial).id)).toMatchObject({
      type: "line", roundness: null, strokeColor: "#2f9e44", backgroundColor: "#b2f2bb", fillStyle: "cross-hatch",
    })
    expect(selected(await scene(page)).points).toEqual(selected(initial).points)
  })
  await change("线条风格", clickOption("漫画家"), { roughness: 2 })
  await change("字体", clickButton("Normal"), { fontFamily: 6, lineHeight: 1.35 }, true)
  await change("字体大小", clickOption("大"), { fontSize: 28 }, true)
  await change("文本对齐", clickOption("居中"), { textAlign: "center" }, true)
  await inspector.getByRole("slider").press("ArrowLeft")
  await expect.poll(async () => (await readStyles()).map(e => e.opacity).sort((a, b) => a - b))
    .toEqual([...Array(9).fill(22), ...Array(20).fill(90)])
  const styled = await readStyles()
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  expect(await readStyles()).toEqual(styled)
  await expect(handles(page)).toHaveCount(6)
})

test("Keep the library and place extension tools next to the toolbar", async ({ page }) => {
  await page.locator("label").filter({ has: page.getByRole("checkbox", { name: "素材库", exact: true }) }).click()
  await expect(page.getByRole("tabpanel")).toBeVisible()
  await button(page, "关闭").click()
  await expect(button(page, "增强工具")).toBeVisible()
  await insert(page)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await expect(batch(page)).toHaveCount(0)
  expect((await chartRows(page))[1]).toBe("维度2 50")
  await tools(page).click()
  await expect(button(page, "雷达图")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(button(page, "雷达图")).toBeHidden()
  await expect(handles(page)).toHaveCount(6)
  await expect(batch(page)).toHaveCount(0)
})

test("Place large text outside the axes and undo font changes", async ({ page }) => {
  const initial = await insert(page)
  const layout = (s: Scene) => s.elements.filter(e => e.type === "text").map(e => ({
    id: e.id, size: e.fontSize,
    bounds: [e.x, e.y, e.width, e.height].map(n => Math.round(n * 100) / 100),
  }))
  const original = layout(initial)
  expect(original).toHaveLength(12)
  await page.getByRole("region", { name: "选定形状操作" }).getByTitle("大", { exact: true }).click()
  await expect.poll(async () => layout(await scene(page)).map(e => e.size)).toEqual(Array(12).fill(28))
  await expect(handles(page)).toHaveCount(6)
  // Compare every text box with every axis end. The chart must reflow as
  // soon as the inspector changes the font, before a vertex is dragged.
  await expect.poll(async () => {
    const s = await scene(page)
    const ends = s.elements.filter(e => e.meta?.role === "axis").map(e => e.points[1])
    return s.elements.filter(e => e.type === "text" && ends.some(p =>
      p.x >= e.x && p.x <= e.x + e.width && p.y >= e.y && p.y <= e.y + e.height)).map(e => e.text)
  }).toEqual([])
  const enlarged = layout(await scene(page))
  await page.keyboard.press("Control+z")
  await expect.poll(async () => layout(await scene(page))).toEqual(original)
  await page.keyboard.press("Control+Shift+z")
  await expect.poll(async () => layout(await scene(page))).toEqual(enlarged)
  await expect(handles(page)).toHaveCount(6)
})

test("Fit long CJK labels across font and value changes", async ({ page }) => {
  await insert(page)
  const names = ["预测能力", "资源效率", "综合评价"].map(name => name.repeat(10))
  for (const [i, name] of names.entries()) {
    const lines = await chartRows(page)
    lines[i] = name + " " + lines[i].split(" ").at(-1)
    await commitLines(page, lines)
    await expect.poll(async () => member(await scene(page), "label", i)?.text).toBe(name)
  }
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  const sizes = [["加大", 36], ["小", 16], ["中", 20], ["大", 28], ["中", 20]] as const
  for (const [title, size] of sizes) {
    await inspector.getByTitle(title, { exact: true }).click()
    await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "text")
      .map(e => e.fontSize)).toEqual(Array(12).fill(size))
    await expect(handles(page)).toHaveCount(6)
  }
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.meta?.role === "value")).toHaveLength(6)
  await inspector.getByRole("button", { name: "Normal", exact: true }).click()
  await expect.poll(async () => (await allRecords(page))
    .filter(e => !e.isDeleted && e.type === "text" && e.fontFamily === 6)).toHaveLength(12)
  // Wait for native font metrics and the resulting element revisions before dragging.
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>(done => requestAnimationFrame(() => done()))
  })
  await expect(handles(page)).toHaveCount(6)
  await dragVertex(page, 1, 45)
  await checkVertex(page, 1, 45)
  const final = await scene(page)
  expect(names.map((_, i) => member(final, "label", i).text)).toEqual(names)
})

test("Switch charts and yield to the native sidebar", async ({ page }) => {
  await page.goto("/?floating=0&e2e=1")
  await ready(page)
  await expect(batch(page)).toBeHidden()
  await insert(page, false)
  await moveGroup(page, -215, 0)
  await editData(page)
  await batch(page).fill((await batch(page).inputValue()).replace("维度2 80", "响应时间 44"))
  await batch(page).press("Control+Enter")
  await checkVertex(page, 1, 44)
  const left = await scene(page)
  const leftPoint = labelCenter(left, 0)

  await insert(page, false)
  await moveGroup(page, 170, 0)
  const right = await scene(page)
  const rightPoint = labelCenter(right, 0)
  const verifySelection = async (chart: Scene, name: string, value: number) => {
    await expect.poll(async () => selected(await scene(page))?.id).toBe(selected(chart).id)
    await expect(handle(page, 1)).toHaveAccessibleName(name + " " + value)
    await expect(batch(page)).toHaveCount(0)
    expect((await chartRows(page))[1]).toBe(name + " " + value)
    await expect(button(page, "编辑数据")).toHaveCount(0)
    await checkVertex(page, 1, value)
  }
  await verifySelection(right, "维度2", 80)
  await page.mouse.click(leftPoint.x, leftPoint.y)
  await verifySelection(left, "响应时间", 44)
  await page.mouse.click(rightPoint.x, rightPoint.y)
  await verifySelection(right, "维度2", 80)

  const toggleSidebar = async () => {
    await tools(page).click()
    await expect(page.getByRole("tabpanel")).toBeVisible()
    await expect(batch(page)).toHaveCount(0)
    await expect(levels(page)).toHaveCount(0)
    await expect(values(page)).toHaveCount(0)
    await button(page, "关闭").click()
    await expect(page.getByRole("tabpanel")).toBeHidden()
  }
  await toggleSidebar()
  await verifySelection(right, "维度2", 80)

  await expect(batch(page)).toHaveCount(0)
  await dragVertex(page, 1, 66)
  await checkVertex(page, 1, 66)
  await expect(batch(page)).toBeHidden()
  await toggleSidebar()
  await expect(batch(page)).toBeHidden()
  await page.mouse.click(300, 760)
  await expect(handles(page)).toHaveCount(0)
  await expect(batch(page)).toBeHidden()
  await page.mouse.click(rightPoint.x, rightPoint.y)
  await verifySelection(right, "维度2", 66)
  await page.mouse.click(leftPoint.x, leftPoint.y)
  await verifySelection(left, "响应时间", 44)
})

async function textPoint(page: Page, role: "label" | "value", index: number) {
  const s = await scene(page)
  const e = member(s, role, index)
  return view(s, { x: e.x + e.width / 2, y: e.y + e.height / 2 })
}

test("Support IME input, validation, Tab and dragging from labels", async ({ page }) => {
  await insert(page)
  const point = await textPoint(page, "label", 1)
  await page.mouse.click(point.x, point.y)
  const name = page.getByLabel("原位修改名称 2", { exact: true })
  const value = page.getByLabel("原位修改数值 2", { exact: true })
  await expect(name).toBeFocused()
  expect(await page.evaluate(() => !!(window as TestWindow).__draw!.getAppState().editingTextElement)).toBe(false)
  await name.fill("优先工单平均响应时长")
  await expect(name).toHaveCSS("text-align", "right")
  const box = (await name.boundingBox())!
  const s = await scene(page)
  expect(box.x).toBeGreaterThan(view(s, axisPoint(s, 1, 100)).x)
  expect(member(s, "label", 1).text).toBe("维度2")
  await name.press("Tab")
  await expect(value).toBeFocused()
  await value.fill("101")
  await expect(value).toHaveAttribute("aria-invalid", "true")
  // Even after a long name pushes the value outwards, it remains directly editable.
  expect(await value.evaluate(el => {
    const r = el.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
  })).toBe(true)
  await value.press("Enter")
  await checkVertex(page, 1, 80)
  await expect(batch(page)).toHaveCount(0)
  const p = await textPoint(page, "value", 1)
  await page.mouse.click(p.x, p.y)
  await value.fill("28")
  await expect(handle(page, 1)).toHaveAccessibleName("优先工单平均响应时长 28")
  await checkVertex(page, 1, 80)
  await value.press("Escape")
  await checkVertex(page, 1, 80)
  await page.mouse.click(p.x, p.y)
  await value.fill("56")
  await value.press("Enter")
  await checkVertex(page, 1, 56)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await moveGroup(page, 40, 25)
  await expect(name).toHaveCount(0)
  await expect(batch(page)).toHaveCount(0)
})

test("Append a dimension in the chart and remove it at its label", async ({ page }) => {
  await insert(page)
  const remove = page.getByTestId("radar-remove-axis")
  await expect(page.getByTestId("radar-add-axis")).toHaveCount(0)
  await commitLines(page, [...await chartRows(page), "维度 7 50"])
  const point = await textPoint(page, "label", 6)
  await page.mouse.click(point.x, point.y)
  const name = page.getByLabel("原位修改名称 7", { exact: true })
  await expect(name).toBeFocused()
  await expect(handles(page)).toHaveCount(7)
  await name.press("Escape")
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(6)
  await checkVertex(page, 1, 80)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(7)
  await checkVertex(page, 6, 50)
  await checkVertex(page, 1, 80)
  const p = await textPoint(page, "label", 6)
  await page.mouse.move(p.x, p.y)
  await expect(remove).toHaveAccessibleName("删除「维度 7」维度")
  const b = (await remove.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 })
  await remove.click()
  await checkVertex(page, 1, 80)
  await expect(handles(page)).toHaveCount(6)
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(7)
  await checkVertex(page, 1, 80)
  await checkVertex(page, 6, 50)
})

test("Keep radar parameters out of the menu and preserve native context menus", async ({ page }) => {
  await tools(page).click()
  await expect(button(page, "雷达图")).toBeVisible()
  await expect(levels(page)).toHaveCount(0)
  await expect(values(page)).toHaveCount(0)
  await page.keyboard.press("Escape")
  await insert(page)
  await expect(batch(page)).toHaveCount(0)
  await expect(levels(page)).toHaveCount(0)
  await tools(page).click()
  await expect(button(page, "雷达图")).toBeVisible()
  await expect(levels(page)).toHaveCount(0)
  await expect(values(page)).toHaveCount(0)
  await expect(page.getByText(/雷达参数|圆形网格|批量编辑/)).toHaveCount(0)
  await expect(page.getByText("每行一项，名称和数值用空格分隔")).toHaveCount(0)
  await page.keyboard.press("Escape")
  const p = await textPoint(page, "label", 1)
  await page.mouse.click(p.x, p.y, { button: "right" })
  await expect(page.getByText("解除编组", { exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: "雷达图操作" })).toHaveCount(0)
  await page.getByText("复制", { exact: true }).click()
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect(batch(page)).toHaveCount(0)
  await page.mouse.click(1260, 695)
  await tools(page).click()
  await expect(levels(page)).toHaveCount(0)
  await expect(values(page)).toHaveCount(0)
})

test("Switch grid shapes and preserve polygon geometry through undo and import", async ({ page }) => {
  const initial = await insert(page)
  const corners = (name: string) => page.getByRole("region", { name: "选定形状操作" })
    .getByTitle(name, { exact: true }).click()
  const stableIds = (s: Scene) => s.elements.filter(e => e.meta!.role !== "ring").map(e => e.id)
  const verify = async (circles: boolean) => {
    await expect(handles(page)).toHaveCount(6)
    await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring"))
      .toHaveLength(circles ? 4 : 0)
    const s = await scene(page)
    const data = selected(s)
    expect(data.meta!.config!.grid).toBe(circles ? "circle" : undefined)
    expect(stableIds(s)).toEqual(stableIds(initial))
    expect(s.elements).toHaveLength(29)
    expect(s.elements.every(e => e.selected)).toBe(true)
    expect(data.points).toHaveLength(7)
    expect(data.points[0]).toEqual(data.points.at(-1))
    const records = await allRecords(page)
    expect(records.find(e => e.id === data.id)).toMatchObject({ type: "line", roundness: null })
    expect(new Set(records.map(e => e.id)).size).toBe(records.length)
    const center = member(s, "axis", 0).points[0]
    for (let i = 0; i < 4; i++) {
      const ring = member(s, "ring", i)
      if (circles) {
        expect(ring.type).toBe("ellipse")
        expect(ring.width).toBeCloseTo(82 * (i + 1))
        expect(ring.height).toBeCloseTo(ring.width)
        expect(ring.x + ring.width / 2).toBeCloseTo(center.x)
        expect(ring.y + ring.height / 2).toBeCloseTo(center.y)
      } else {
        expect(ring.type).toBe("line")
        expect(ring.points).toHaveLength(7)
        expect(ring.points[0]).toEqual(ring.points.at(-1))
      }
    }
    for (let i = 0; i < 6; i++) await checkVertex(page, i, selected(s).meta!.config!.dims[i].value)
  }
  await corners("圆润")
  await verify(true)
  await page.keyboard.press("Control+z")
  await verify(false)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements).toHaveLength(0)
  await page.keyboard.press("Control+Shift+z")
  await verify(false)
  await page.keyboard.press("Control+Shift+z")
  await verify(true)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await corners("尖锐")
  await verify(false)
  await page.keyboard.press("Control+z")
  await verify(true)
  await page.keyboard.press("Control+Shift+z")
  await verify(false)
  await corners("圆润")
  await verify(true)
  const file = await exportFile(page)
  await loadFile(page, file)
  const s = await scene(page)
  const e = s.elements.find(e => e.text === "维度1")!
  const p = view(s, { x: e.x + e.width / 2, y: e.y + e.height / 2 })
  await page.mouse.click(p.x, p.y)
  await verify(true)
  await checkVertex(page, 1, 50)
  await dragVertex(page, 1, 71)
  await checkVertex(page, 1, 71)
  await corners("尖锐")
  await verify(false)
})

test("Drag overlapping vertices in circular charts at different zoom levels", async ({ page }) => {
  await insert(page)
  await commitLines(page, (await chartRows(page)).slice(0, 5))
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  await inspector.getByTitle("圆润", { exact: true }).click()
  await expect(handles(page)).toHaveCount(5)
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  expect(selected(await scene(page)).points).toHaveLength(6)
  const right = await textPoint(page, "value", 1)
  await page.mouse.move(right.x, right.y)
  const remove = page.getByTestId("radar-remove-axis")
  await expect(remove).toBeVisible()
  await expect(remove).toBeInViewport({ ratio: 1 })
  await dragVertex(page, 0, 0)
  await dragVertex(page, 1, 0)
  await checkVertex(page, 0, 0)
  await checkVertex(page, 1, 0)
  await commitLines(page, ["准确率 100", ...(await chartRows(page)).slice(1)])
  await checkVertex(page, 0, 100)
  await dragVertex(page, 1, 80)
  await checkVertex(page, 1, 80)
  await moveGroup(page, -85, -12)
  const before = await scene(page)
  const group = before.elements.filter(e => e.group === selected(before).group)
  const corner = view(before, {
    x: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.x) : [e.x + e.width])),
    y: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.y) : [e.y + e.height])),
  })
  await page.keyboard.down("Shift")
  await drag(page, { x: corner.x + 4, y: corner.y + 4 }, { x: corner.x + 60, y: corner.y + 60 })
  await page.keyboard.up("Shift")
  await expect.poll(async () => selected(await scene(page))?.width).toBeGreaterThan(selected(before).width)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await commitLines(page, (await chartRows(page)).slice(0, 3))
  await expect(handles(page)).toHaveCount(3)
  await dragVertex(page, 2, 44)
  await checkVertex(page, 2, 44)
  await commitLines(page, [...await chartRows(page), ...Array.from({ length: 9 }, (_, i) => "维度 " + (i + 4) + " 50")])
  await expect(handles(page)).toHaveCount(12)
  await dragVertex(page, 11, 77)
  await checkVertex(page, 11, 77)
  expect((await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  await inspector.getByTitle("尖锐", { exact: true }).click()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(0)
  expect(selected(await scene(page)).points).toHaveLength(13)
  await checkVertex(page, 11, 77)
})

test("Validate and commit multiline data in one transaction", async ({ page }) => {
  const original = await insert(page)
  const group = selected(original).group
  const before = await restoredRecords(page)
  const input = await editData(page)
  const initialText = await input.inputValue()
  await expect(input).toHaveAttribute("placeholder", "A 90\nB 80\nC 70")
  await expect(input).not.toHaveAttribute("title")
  await input.clear()
  await expect(page.locator("textarea:placeholder-shown")).toHaveCount(1)
  await expect(input).toHaveAttribute("aria-invalid", "false")
  await expect(page.getByRole("alert")).toHaveCount(0)
  await input.press("Control+Enter")
  await expect(input).toBeFocused()
  await checkRadarDraft(page, "", group)
  const text = "F1 分数\t100\n\n时效性\t0\n覆盖度\t77\n预测能力\t63"
  await input.fill(text)
  await expect(page.locator("textarea:placeholder-shown")).toHaveCount(0)
  await input.press("Control+End")
  await input.press("Enter")
  await expect(input).toHaveValue(text + "\n")
  await expect(handles(page)).toHaveCount(0)
  await expect(page.locator(".xee-preview")).toHaveCount(0)
  await checkRadarDraft(page, text + "\n", group)
  await input.press("Escape")
  await expect(input).toHaveCount(0)
  await expect(handles(page)).toHaveCount(6)
  expect(await restoredRecords(page)).toEqual(before)
  await editData(page)
  await input.press("Control+Enter")
  await expect(input).toHaveCount(0)
  await expect(handles(page)).toHaveCount(6)
  expect(await restoredRecords(page)).toEqual(before)
  await editData(page)
  await expect(input).toHaveValue(initialText)
  await input.fill(text.replace("77", "101"))
  await input.press("Control+Enter")
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await expect(page.getByRole("alert")).toContainText("第 4 行")
  await checkRadarDraft(page, text.replace("77", "101"), group)
  await input.fill(text)
  await input.press("Control+Enter")
  await expect(input).toHaveCount(0)
  expect(await chartRows(page)).toEqual(["F1 分数 100", "时效性 0", "覆盖度 77", "预测能力 63"])
  await checkVertex(page, 2, 77)
  await page.keyboard.press("Control+z")
  await expect.poll(() => chartRows(page)).toEqual(initialText.split("\n"))
  expect(selected(await scene(page))).toEqual(selected(original))
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(4)
  await checkVertex(page, 1, 0)
  await checkVertex(page, 3, 63)
})

test("Preserve a legacy chart's two grid rings and hidden values through data edits and reopening", async ({ page }) => {
  // Keep the 50% and 100% rings in a real Draw file. When numbers are hidden,
  // labels are aligned to their own axis rather than to a label/value pair.
  type Part = { x: number; width: number; textAlign?: string; customData: { excalidrawExtensions: Metadata } }
  const fixture = JSON.parse(await readFile("examples/radar.excalidraw", "utf8")) as { elements: Part[] }
  const meta = (p: Part) => p.customData.excalidrawExtensions
  const numbers = fixture.elements.filter(p => meta(p).role === "value")
  fixture.elements = fixture.elements.filter(p => {
    const tag = meta(p)
    if (tag.role === "value") return false
    if (tag.role === "ring") {
      if (tag.index % 2 === 0) return false
      tag.index = (tag.index - 1) / 2
    }
    if (tag.role === "label") {
      const value = numbers.find(n => meta(n).index === tag.index)!
      const extra = value.x + value.width - p.x - p.width
      if (tag.index % 3 === 0) { p.x += extra / 2; p.textAlign = "center" }
      else if (tag.index < 3) p.textAlign = "left"
      else p.x += extra
    }
    if (tag.role === "polygon") Object.assign(tag.config!, { levels: 2, showValues: false })
    return true
  })
  const select = async (bytes: Buffer) => {
    await loadFile(page, bytes)
    const s = await scene(page)
    const axis = s.elements.find(e => e.meta?.role === "axis")!
    const p = view(s, axis.points[0])
    await page.mouse.click(p.x, p.y)
    await expect(handle(page)).toBeVisible()
  }
  const verify = async (n: number, name: string) => {
    await expect(handles(page)).toHaveCount(n)
    await expect(handle(page, 1)).toHaveAccessibleName(name)
    const s = await scene(page)
    expect(selected(s).meta!.config).toMatchObject({ levels: 2, showValues: false })
    expect(s.elements.filter(e => e.meta?.role === "ring")).toHaveLength(2)
    expect(s.elements.filter(e => e.meta?.role === "value")).toHaveLength(0)
  }
  await select(Buffer.from(JSON.stringify(fixture)))
  await verify(6, "时效性 80")
  await commitLines(page, ["甲 100", "响应时长 33", "丙 0"])
  await verify(3, "响应时长 33")
  await page.keyboard.press("Control+z")
  await verify(6, "时效性 80")
  await page.keyboard.press("Control+Shift+z")
  await verify(3, "响应时长 33")
  await dragVertex(page, 1, 72)
  await verify(3, "响应时长 72")
  await select(await exportFile(page))
  await verify(3, "响应时长 72")
})

test("Undo and redo changes to grid shape and axes", async ({ page }) => {
  await insert(page)
  const corners = (name: string) => page.getByRole("region", { name: "选定形状操作" })
    .getByTitle(name, { exact: true }).click()
  const verify = async (n: number, levels: number, circles: boolean) => {
    await expect(handles(page)).toHaveCount(n)
    await expect.poll(async () => {
      const s = await scene(page)
      const rings = s.elements.filter(e => e.meta?.role === "ring")
      return [
        s.elements.length, selected(s)?.points.length, rings.length,
        rings.every(e => circles ? e.type === "ellipse" && e.width === e.height : e.points.length === n + 1),
      ]
    }).toEqual([levels + 4 * n + 1, n + 1, levels, true])
  }
  await corners("圆润")
  await verify(6, 4, true)
  // Open on the unfilled part of the grid. Clicking a line in 0.18.1 can
  // add a selection-only history entry for selectedLinearElement.
  const next = (await chartRows(page)).slice(0, 5).join("\n")
  await editData(page, "维度文本", { x: 125, y: -35 })
  await batch(page).fill(next)
  await batch(page).press("Control+Enter")
  await verify(5, 4, true)
  await corners("尖锐")
  await verify(5, 4, false)
  const steps = [[6, 4, false], [6, 4, true], [5, 4, true], [5, 4, false]] as const
  for (const [n, levels, circles] of steps.slice(0, -1).reverse()) {
    await page.keyboard.press("Control+z")
    await verify(n, levels, circles)
  }
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements).toHaveLength(0)
  for (const [n, levels, circles] of steps) {
    await page.keyboard.press("Control+Shift+z")
    await verify(n, levels, circles)
  }
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
})

test("Single click selects, double click edits inside the outline, grid and data area", async ({ page }) => {
  const initial = await insert(page)
  const center = member(initial, "axis", 0).points[0]
  const original = await restoredRecords(page)
  const text = (await chartRows(page)).join("\n")
  for (const [dx, dy] of [[125, -35], [0, -82], [30, 23], [0, 0]]) {
    const p = view(initial, { x: center.x + dx, y: center.y + dy })
    await page.mouse.click(320, 750)
    await expect(handles(page)).toHaveCount(0)
    await page.mouse.click(p.x, p.y)
    await expect(handles(page)).toHaveCount(6)
    await expect(batch(page)).toHaveCount(0)
    await page.mouse.dblclick(p.x, p.y)
    await expect(batch(page)).toBeFocused()
    await expect(batch(page)).toHaveValue(text)
    await expect(handles(page)).toHaveCount(0)
    await checkRadarDraft(page, text, selected(initial).group)
    await batch(page).press("Escape")
    await expect(handles(page)).toHaveCount(6)
    expect(await restoredRecords(page)).toEqual(original)
  }
  await handle(page, 1).click()
  await expect(batch(page)).toHaveCount(0)
  const label = labelCenter(initial, 0)
  await page.mouse.click(label.x, label.y)
  await expect(page.getByLabel("原位修改名称 1", { exact: true })).toBeFocused()
  await expect(batch(page)).toHaveCount(0)
  await page.keyboard.press("Escape")
  expect(await restoredRecords(page)).toEqual(original)
  await moveGroup(page, -65, 20)
  await expect(batch(page)).toHaveCount(0)
  await dragVertex(page, 1, 66)
  await checkVertex(page, 1, 66)
  await expect(batch(page)).toHaveCount(0)
  const input = await editData(page)
  await expect(input).toHaveValue(/维度2 66/)
})

test("Select inside the frame without capturing outer margins", async ({ page }) => {
  const initial = await insert(page)
  const center = member(initial, "axis", 0).points[0]
  const at = (s: Scene, dx: number, dy: number) => view(s, { x: center.x + dx, y: center.y + dy })
  const point = at(initial, 125, -35)
  const original = await allRecords(page)
  await page.mouse.click(360, 680)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(point.x, point.y)
  await expect(handles(page)).toHaveCount(6)
  await expect(batch(page)).toHaveCount(0)
  await page.mouse.click(point.x, point.y)
  await expect(handles(page)).toHaveCount(6)
  expect((await scene(page)).elements.every(e => e.selected)).toBe(true)
  expect(await allRecords(page)).toEqual(original)
  await commitLines(page, (await chartRows(page)).slice(0, 3))
  const gap = at(initial, -49, 132)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(0)
  const label = labelCenter(initial, 0)
  await page.mouse.click(label.x, label.y)
  await expect(handles(page)).toHaveCount(3)
  await page.getByTitle("圆润", { exact: true }).click()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  await page.mouse.click(360, 680)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(3)
  const target = { x: gap.x - 71, y: gap.y - 29 }
  await drag(page, gap, target)
  await expect.poll(async () => member(await scene(page), "axis", 0).x).toBeCloseTo(center.x - 71, 0)
  await page.mouse.move(720, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -50)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).not.toBe(initial.zoom)
  const moved = at(await scene(page), -49 - 71, 132 - 29)
  await page.mouse.click(360, 680)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(moved.x, moved.y)
  await expect(handles(page)).toHaveCount(3)
  await dragVertex(page, 1, 51)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
})

test("Double-click to edit text without entering a group", async ({ page }) => {
  await insert(page)
  await commitLines(page, (await chartRows(page)).slice(0, 4))
  await page.getByTitle("圆润", { exact: true }).click()
  const groupState = () => page.evaluate(() => {
    const state = (window as TestWindow).__draw!.getAppState()
    return [Object.keys(state.selectedElementIds).length, !!state.editingGroupId, !!state.editingTextElement]
  })
  const p = await textPoint(page, "label", 0)
  const input = page.getByLabel("原位修改名称 1", { exact: true })
  for (const selectedFirst of [false, true, false]) {
    if (!selectedFirst) await page.mouse.click(360, 680)
    await page.mouse.dblclick(p.x, p.y)
    await expect(input).toBeFocused()
    expect(await groupState()).toEqual([21, false, false]) // four rings, polygon, four axes, markers, labels and values
    await input.press("Escape")
  }
  await page.mouse.click(360, 680)
  await page.mouse.dblclick(p.x, p.y)
  await input.fill("命中率")
  await input.press("Enter")
  await expect(handle(page, 0)).toHaveAccessibleName("命中率 90")
  const chart = await scene(page)
  const center = member(chart, "axis", 0).points[0]
  for (const dx of [30, 130]) {
    const q = view(chart, { x: center.x + dx, y: center.y - 30 })
    await page.mouse.click(360, 680)
    await page.mouse.dblclick(q.x, q.y)
    await expect(batch(page)).toBeFocused()
    await expect(handles(page)).toHaveCount(0)
    expect(await groupState()).toEqual([0, false, true])
    await checkRadarDraft(page, radarRows(chart).join("\n"), selected(chart).group)
    await batch(page).press("Escape")
  }
  const number = await textPoint(page, "value", 1)
  await page.mouse.click(360, 680)
  await page.mouse.dblclick(number.x, number.y)
  const value = page.getByLabel("原位修改数值 2", { exact: true })
  await expect(value).toBeFocused()
  await value.fill("36")
  await value.press("Enter")
  await checkVertex(page, 1, 36)
  expect(await groupState()).toEqual([21, false, false])
  await moveGroup(page, -40, 22)
  const after = await scene(page)
  for (const role of ["label", "axis"]) {
    expect(member(after, role, 1).x).toBeCloseTo(member(chart, role, 1).x - 40, 0)
  }
  const point = await textPoint(page, "label", 0)
  await page.keyboard.down("Control")
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up("Control")
  await expect(handles(page)).toHaveCount(0)
  expect(await groupState()).toEqual([1, true, false])
})

test("Respect selection boxes, view mode, native tools and other shapes", async ({ page }) => {
  const s = await insert(page)
  const c = member(s, "axis", 0).points[0]
  const p = view(s, { x: c.x + 125, y: c.y - 35 })
  await page.mouse.click(360, 680)
  await drag(page, p, { x: p.x + 9, y: p.y + 16 })
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.down("Shift")
  await page.mouse.click(p.x, p.y)
  await page.keyboard.up("Shift")
  await expect(handles(page)).toHaveCount(0)
  await button(page, "只读").click()
  await page.mouse.click(p.x, p.y)
  await button(page, "退出只读").click()
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.press("r")
  await drag(page, p, { x: p.x + 70, y: p.y + 55 })
  await page.keyboard.press("Escape")
  await page.mouse.click(360, 680)
  await page.mouse.click(p.x, p.y + 15)
  const active = (await scene(page)).elements.filter(e => e.selected)
  expect(active.map(e => e.type)).toEqual(["rectangle"])
  await expect(handles(page)).toHaveCount(0)
})

test("Keep the data editor on the chart after moving, zooming and reselecting", async ({ page }) => {
  const original = await insert(page)
  async function checkPosition() {
    const s = await scene(page)
    const center = view(s, member(s, "axis", 0).points[0])
    const input = await editData(page)
    const rect = (await input.boundingBox())!
    expect(Math.abs(rect.x + rect.width / 2 - center.x)).toBeLessThan(4)
    expect(Math.abs(rect.y + rect.height / 2 - center.y)).toBeLessThan(4)
    await expect(input).toBeInViewport({ ratio: 1 })
    await input.press("Escape")
    return rect
  }
  const start = await checkPosition()
  const lines = await chartRows(page)
  await commitLines(page, lines.map(line => line.replace("维度2", "平均响应时间")))
  await checkPosition()
  await commitLines(page, lines)
  await dragVertex(page, 1, 50)
  const label = labelCenter(await scene(page), 0)
  await page.mouse.move(label.x, label.y)
  await page.mouse.down()
  for (let step = 1; step <= 6; step++) {
    await page.mouse.move(label.x - 16 * step, label.y + 2 * step)
    await expect(batch(page)).toHaveCount(0)
  }
  await page.mouse.up()
  const moved = await checkPosition()
  expect(moved.x - start.x).toBeCloseTo(-96, 0)
  expect(moved.y - start.y).toBeCloseTo(12, 0)
  const point = labelCenter(await scene(page), 0)
  await page.mouse.click(360, 680)
  await expect(batch(page)).toHaveCount(0)
  await page.mouse.click(point.x, point.y)
  await expect(handles(page)).toHaveCount(6)
  await page.mouse.move(720, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -100)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeGreaterThan(original.zoom)
  await checkPosition()
  expect(selected(await scene(page)).id).toBe(selected(original).id)
})

test("Escape cancels batch edits and vertex dragging without applying stale data", async ({ page }) => {
  const initial = await insert(page)
  const before = await restoredRecords(page)
  const input = await editData(page)
  const text = await input.inputValue()
  await input.fill(text.replace("维度2 80", "维度2 35"))
  await input.press("Escape")
  await expect(input).toHaveCount(0)
  await expect(handles(page)).toHaveCount(6)
  expect(await restoredRecords(page)).toEqual(before)
  await checkVertex(page, 1, 80)
  await dragVertex(page, 1, 60, "Escape")
  await checkVertex(page, 1, 80)
  await expect(await editData(page)).toHaveValue(text)
  await input.fill(text.replace("维度2 80", "维度2 35"))
  await checkRadarDraft(page, text.replace("维度2 80", "维度2 35"), selected(initial).group)
  await page.mouse.click(315, 765)
  await expect(input).toHaveCount(0)
  // Reselecting the chart can create a native selection-only undo step.
  const changed = await scene(page)
  const polygon = polygons(changed)[0]
  const expected = axisPoint(initial, 1, 35)
  expect(polygon.meta!.config!.dims[1].value).toBe(35)
  expect(polygon.points[1]).toEqual({ x: expect.closeTo(expected.x, 1), y: expect.closeTo(expected.y, 1) })
  if (polygon.meta!.config!.markers) {
    const dot = changed.elements.find(el => el.id === member(initial, "marker", 1).id)!
    expect(dot.type).toBe("ellipse")
    expect(dot.x + dot.width / 2).toBeCloseTo(expected.x, 1)
    expect(dot.y + dot.height / 2).toBeCloseTo(expected.y, 1)
  }
  expect(changed.elements.find(el => el.id === member(initial, "value", 1).id)?.text).toBe("35")
  await page.keyboard.press("Control+z")
  await expect.poll(async () => polygons(await scene(page))[0]?.meta?.config?.dims[1].value).toBe(80)
  if (!(await handles(page).count())) {
    const point = labelCenter(initial, 0)
    await page.mouse.click(point.x, point.y)
  }
  await expect(handles(page)).toHaveCount(6)
  await checkVertex(page, 1, 80)
  await expect(page.getByTitle("圆润", { exact: true })).toBeVisible()
})

test("A chart edit keeps unrelated changes and abandons a stale draft", async ({ page }) => {
  const rectangle = await drawRectangle(page)
  const original = await insert(page)
  const id = selected(original).id
  const text = await editData(page)
  const source = await text.inputValue()
  await text.fill(source.replace("维度2 80", "维度2 68"))
  await checkRadarDraft(page, source.replace("维度2 80", "维度2 68"), selected(original).group)
  await remoteUpdate(page, [rectangle.id], { x: 375 })
  await expect(text).toBeFocused()
  await text.press("Control+Enter")
  await checkVertex(page, 1, 68)
  expect((await scene(page)).elements.find(e => e.id === rectangle.id)?.x).toBe(375)
  await editData(page)
  await text.fill(source.replace("维度2 80", "维度2 39"))
  await checkRadarDraft(page, source.replace("维度2 80", "维度2 39"), selected(original).group)
  await remoteUpdate(page, [id], { annotate: true })
  await expect(text).toHaveCount(0)
  await checkVertex(page, 1, 68)
  expect((await allRecords(page)).find(e => e.id === id)?.customData?.thirdParty).toEqual({ note: id })
  await editData(page)
  await text.fill(source)
  await remoteUpdate(page, original.elements.filter(e => e.group === selected(original).group).map(e => e.id), { isDeleted: true })
  await expect(text).toHaveCount(0)
  await expect(handles(page)).toHaveCount(0)
  expect((await scene(page)).elements.map(e => e.id)).toEqual([rectangle.id])
})

test("Keep a recoverable text draft if the host removes part of the hidden group", async ({ page }) => {
  const initial = await insert(page)
  const input = await editData(page)
  const draft = "成本 71\n速度 82\n质量 93"
  await input.fill(draft)
  const removed = member(initial, "axis", 1).id
  await page.evaluate(id => {
    const api = (window as TestWindow).__draw!
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().filter(e => e.id !== id),
      captureUpdate: "NEVER",
    })
  }, removed)
  await expect(input).toHaveCount(0)
  const saved = await scene(page)
  expect(saved.elements).toMatchObject([{ type: "text", text: draft, meta: { role: "source" } }])
  expect((await allRecords(page)).some(e => e.id === removed)).toBe(false)
  const pos = view(saved, saved.elements[0])
  await page.mouse.dblclick(pos.x + 10, pos.y + 10)
  await expect(input).toHaveValue(draft)
  await input.press("Control+Enter")
  await expect(handles(page)).toHaveCount(3)
  expect(await chartRows(page)).toEqual(draft.split("\n"))
  expect((await allRecords(page)).some(e => e.id === removed)).toBe(false)
})

test("Store valid and invalid rows in one native text draft until the chart is committed", async ({ page }) => {
  const original = await insert(page)
  const group = selected(original).group
  const six = radarRows(original)
  const firstLabel = member(original, "label", 0)
  const text = await editData(page)
  await expect(text).toHaveCSS("resize", "none")
  const full = [...six, ...Array.from({ length: 6 }, (_, i) => "测试维度 " + i + " 50")]
  for (const lines of [six.slice(0, 3), [], full]) {
    await text.fill(lines.join("\n"))
    await expect(text).toBeFocused()
    await expect(handles(page)).toHaveCount(0)
    await checkRadarDraft(page, lines.join("\n"), group)
    const { elements } = await scene(page)
    expect(elements).toHaveLength(1)
    expect(elements[0]).toMatchObject({ id: firstLabel.id, type: "text", selected: false })
  }
  await text.fill([...full, "额外维度 50"].join("\n"))
  await text.press("Control+Enter")
  await expect(text).toBeFocused()
  await expect(page.getByRole("alert")).toContainText("第 13 行")
  await checkRadarDraft(page, [...full, "额外维度 50"].join("\n"), group)
  await text.fill(full.join("\n"))
  await text.press("Control+Enter")
  await expect(handles(page)).toHaveCount(12)
  expect(await chartRows(page)).toEqual(full)
  await commitLines(page, ["测试中文长名称 100", ...six])
  expect(selected(await scene(page)).meta!.config).toMatchObject({ levels: 4, showValues: true })
})

test("Export a live radar draft and resume it on a fresh page with one-step undo", async ({ page, browser, baseURL }) => {
  const chart = await insert(page)
  const id = member(chart, "label", 0).id
  const draft = "成本 50\n时效 82\n覆盖度"
  const input = await editData(page)
  await input.fill(draft)
  await checkRadarDraft(page, draft, selected(chart).group)
  const data = await exportFile(page, "snapshot")
  await expect(input).toBeFocused()
  const file = JSON.parse(data.toString())
  expect(file.elements).toHaveLength(1)
  expect(file.elements[0]).toMatchObject({
    type: "text", id, originalText: draft, groupIds: [],
    customData: { excalidrawExtensions: {
      kind: "radar", schemaVersion: 1, role: "source", radii: { x: 164, y: 164 },
    } },
  })
  const fresh = await browser.newPage({ baseURL, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
  await fresh.route("**/*", route =>
    new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
  try {
    await open(fresh)
    await loadFile(fresh, data)
    const restored = await scene(fresh)
    expect(restored.elements).toHaveLength(1)
    expect(restored.elements[0]).toMatchObject({ id, text: draft, type: "text", meta: { role: "source" } })
    await expect(batch(fresh)).toHaveCount(0)
    const corner = view(restored, restored.elements[0])
    await fresh.mouse.dblclick(corner.x + 12, corner.y + 10)
    await expect(batch(fresh)).toBeFocused()
    await expect(batch(fresh)).toHaveValue(draft)
    await checkRadarDraft(fresh, draft, selected(chart).group)
    const complete = draft + " 91"
    await batch(fresh).fill(complete)
    await batch(fresh).press("Control+Enter")
    await expect(handles(fresh)).toHaveCount(3)
    expect(await chartRows(fresh)).toEqual(complete.split("\n"))
    expect(member(await scene(fresh), "label", 0).id).toBe(id)
    await fresh.keyboard.press("Control+z")
    await expect.poll(async () => (await scene(fresh)).elements).toMatchObject([
      { id, text: draft, type: "text", meta: { role: "source" } },
    ])
    await expect(batch(fresh)).toHaveCount(0)
    await fresh.keyboard.press("Control+Shift+z")
    await expect(handles(fresh)).toHaveCount(3)
    expect(await chartRows(fresh)).toEqual(complete.split("\n"))
  } finally {
    await fresh.close()
  }
})

test("Keep in-chart validation readable and clear it after correction", async ({ page }) => {
  await insert(page)
  const lines = await chartRows(page)
  const text = await editData(page)
  const tip = page.getByRole("alert")
  await text.fill("甲 20\n\n乙 123\n丙 70")
  await expect(tip).toContainText("第 3 行")
  await expect(tip).toBeInViewport({ ratio: 1 })
  expect(await tip.getAttribute("id")).toEqual(await text.getAttribute("aria-describedby"))
  await text.fill([...lines, ...lines, "超限 50"].join("\n"))
  await expect(tip).toContainText("第 13 行")
  await text.press("Control+End")
  await expect(tip).toBeInViewport({ ratio: 1 })
  await text.fill(lines.join("\n"))
  await expect(tip).toHaveCount(0)
  await text.press("Escape")
  await page.setViewportSize({ width: 580, height: 460 })
  await expect.poll(async () => (await scene(page)).width).toBe(580)
  await page.evaluate(() => (window as TestWindow).__draw!.scrollToContent(undefined, { fitToContent: true, animate: false }))
  await editData(page)
  await text.fill("甲 20\n乙 123\n丙 70")
  await expect(tip).toBeInViewport({ ratio: 1 })
  await expect(text).toBeInViewport({ ratio: 1 })
  await text.press("Escape")
  await expect(tip).toHaveCount(0)
  expect(await chartRows(page)).toEqual(lines)
})

test("Dragging in the chart editor selects text without moving the group", async ({ page }) => {
  await insert(page)
  const before = await restoredRecords(page)
  const text = await editData(page)
  const area = (await text.boundingBox())!
  const from = { x: area.x + 14, y: area.y + 17 }
  await drag(page, from, { x: from.x + 63, y: from.y + 22 })
  expect(await text.evaluate(el => {
    const input = el as HTMLTextAreaElement
    return input.selectionEnd > input.selectionStart
  })).toBe(true)
  await text.press("Escape")
  expect(await restoredRecords(page)).toEqual(before)
  await expect(handles(page)).toHaveCount(6)
  await checkVertex(page, 1, 80)
})

test("Align the extension tool across themes and viewport sizes", async ({ page }) => {
  await page.goto("/?floating=0&e2e=1")
  await ready(page)
  const metrics = async (name: RegExp) => {
    const row = page.getByRole("button", { name })
    await row.hover()
    return row.evaluate(el => {
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const icon = el.querySelector("svg")!.getBoundingClientRect()
      return {
        height: r.height, font: s.font, color: s.color, hover: s.backgroundColor,
        padding: s.padding, margin: s.margin, gap: s.columnGap, corners: s.borderRadius,
        icon: [icon.x - r.x, icon.y - r.y, icon.width, icon.height],
      }
    })
  }
  const more = button(page, "更多工具")
  await more.click()
  const normal = await metrics(/画框工具/)
  await page.keyboard.press("Escape")
  await tools(page).click()
  const tabs = page.getByRole("tab")
  await expect(tabs).toHaveCount(3)
  const extension = page.getByRole("tab", { name: "增强工具" })
  await expect(extension).toHaveText("")
  expect((await extension.boundingBox())!.width).toBe((await tabs.first().boundingBox())!.width)
  expect(await metrics(/^雷达图$/)).toEqual(normal)
  await expect(button(page, "雷达图").locator("svg")).toHaveCount(1)
  await open(page)
  for (const [width, theme] of [[1440, "light"], [2048, "dark"]] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => (await scene(page)).width).toBe(width)
    await page.evaluate(theme => (window as TestWindow).__draw!.updateScene({ appState: { theme } }), theme)
    await more.click()
    const native = await metrics(/画框工具/)
    const original = (await page.getByRole("button", { name: /画框工具/ }).boundingBox())!
    const trigger = (await more.boundingBox())!
    await page.keyboard.press("Escape")
    await tools(page).click()
    const custom = (await tools(page).boundingBox())!
    expect([custom.y, custom.width, custom.height]).toEqual([trigger.y, trigger.width, trigger.height])
    expect(custom.x - trigger.x - trigger.width).toBe(16)
    expect(await metrics(/^雷达图$/)).toEqual(native)
    expect(await metrics(/^Markdown$/)).toEqual(native)
    const item = (await button(page, "Markdown").boundingBox())!
    expect(item.y - custom.y).toBe(original.y - trigger.y)
    expect(item.x + item.width - custom.x).toBeCloseTo(original.x + original.width - trigger.x, 0)
    await page.keyboard.press("Escape")
    await expect(button(page, "雷达图")).toBeHidden()
  }
})

test("Prevent browser zoom over controls while preserving canvas zoom", async ({ page }) => {
  const start = await insert(page)
  // Headless browsers may not apply page zoom. Check the real wheel event's
  // final cancellation flag even when propagation stops before bubbling.
  const events = await page.evaluateHandle(() => {
    const seen: WheelEvent[] = []
    window.addEventListener("wheel", event => seen.push(event), { capture: true, passive: true })
    return seen
  })
  const wheel = async (ctrl = true) => {
    const i = await events.evaluate(list => list.length)
    if (ctrl) await page.keyboard.down("Control")
    await page.mouse.wheel(0, 88)
    if (ctrl) await page.keyboard.up("Control")
    await expect.poll(() => events.evaluate((list, index) => {
      const e = list[index]
      return e && [e.ctrlKey, e.defaultPrevented]
    }, i)).toEqual([ctrl, ctrl])
  }
  for (const target of [page.getByTitle("圆润", { exact: true }), handle(page, 2)]) {
    await target.hover()
    await wheel()
    expect((await scene(page)).zoom).toBe(start.zoom)
  }
  await tools(page).click()
  await button(page, "雷达图").hover()
  await wheel()
  expect((await scene(page)).zoom).toBe(start.zoom)
  await page.keyboard.press("Escape")
  const text = await editData(page)
  await text.fill("测试 60\n".repeat(24))
  await text.press("Control+Home")
  await text.hover()
  // Edge can leave a small nonzero scroll offset when revealing the caret.
  const beforeWheel = await text.evaluate(el => el.scrollTop)
  await wheel()
  expect(await text.evaluate(el => el.scrollTop)).toBe(beforeWheel)
  await wheel(false)
  await expect.poll(() => text.evaluate(el => el.scrollTop)).toBeGreaterThan(beforeWheel)
  await text.press("Escape")
  const after = await scene(page)
  expect([after.zoom, after.scrollX, after.scrollY]).toEqual([start.zoom, start.scrollX, start.scrollY])
  expect(selected(after)).toEqual(selected(start))
  await page.mouse.move(410, 600)
  await wheel()
  await expect.poll(async () => (await scene(page)).zoom).toBeLessThan(start.zoom)
})

const mixed = "面积是 $\\pi r^2$，直径是 $2r$"
const integral = "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$"
async function nativeSource(page: Page) {
  return page.evaluate(() => {
    const active = (window as TestWindow).__draw!.getAppState().editingTextElement
    return active?.type === "text" ? active.originalText : null
  })
}
async function insertAndFinish(page: Page, text: string) {
  await page.keyboard.insertText(text)
  // The editing snapshot still holds the source at focus time. Wait for the
  // live scene to receive the keystrokes before clicking off the text.
  await page.waitForFunction(value => {
    const api = (window as TestWindow).__draw!
    const id = api.getAppState().editingTextElement?.id
    return api.getSceneElements().some(e => e.id === id && e.type === "text" && e.originalText === value)
  }, text)
  await page.mouse.click(990, 740)
  await expect.poll(() => nativeSource(page)).toBeNull()
}
async function typeText(page: Page, text: string, x = 510, y = 385) {
  await page.mouse.click(320, 760)
  await page.keyboard.press("t")
  await page.mouse.click(x, y)
  await expect.poll(() => nativeSource(page)).toBe("")
  await insertAndFinish(page, text)
}
const completion = (page: Page) => page.getByRole("listbox", { name: "命令补全" })
const editor = (page: Page) => page.locator("textarea.excalidraw-wysiwyg")
const markdown = (s: Scene) => s.elements.filter(e => e.type === "image" && e.meta?.kind === "markdown")
const sources = async (page: Page) => markdown(await scene(page)).map(e => e.meta!.source)
type Note = Scene["elements"][number]
async function beginCommand(page: Page, x = 405, y = 305) {
  await tools(page).click()
  await button(page, "Markdown").click()
  await page.mouse.click(x, y)
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue("")
  return editor(page)
}

async function committed(page: Page, source: string) {
  await expect(editor(page)).toHaveCount(0)
  await expect.poll(() => sources(page)).toContain(source)
  const note = markdown(await scene(page)).find(n => n.meta!.source === source)!
  expect(note.meta).toMatchObject({ schemaVersion: 1, kind: "markdown", source })
  expect(note.fileId).toBeTruthy()
  await expect(page.locator(".xee-math-layer, .xee-scene-slice")).toHaveCount(0)
  return note
}

async function submit(page: Page, source: string) {
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText(source)
  await expect(editor(page)).toHaveValue(source)
  await page.keyboard.press("Control+Enter")
  return committed(page, source)
}

async function createNote(page: Page, source: string, x = 510, y = 385) {
  await beginCommand(page, x, y)
  return submit(page, source)
}

async function center(page: Page, note: Note) {
  return view(await scene(page), { x: note.x + note.width / 2, y: note.y + note.height / 2 })
}

async function editNote(page: Page, note: Note) {
  const p = await center(page, note)
  await page.mouse.dblclick(p.x, p.y)
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue(note.meta!.source!)
}

// Decode the actual file in the scene. This also works on the plain editor,
// where no extension code (including the renderer) is loaded.
async function inspectSvg(page: Page, note: Note) {
  const svg = await page.evaluate(id => {
    const file = (window as TestWindow).__draw!.getFiles()[id!]
    const comma = file.dataURL.indexOf(",")
    const prefix = file.dataURL.slice(0, comma)
    const payload = file.dataURL.slice(comma + 1)
    const source = prefix.includes(";base64")
      ? new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0)))
      : decodeURIComponent(payload)
    const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement
    const shapes = Array.from(root.querySelectorAll(":scope svg path")).map(p => p.getAttribute("d"))
    const uses = Array.from(root.querySelectorAll("use"))
    return {
      mime: file.mimeType, prefix, tag: root.localName, shapes,
      width: parseFloat(root.getAttribute("width")!), height: parseFloat(root.getAttribute("height")!),
      equations: root.querySelectorAll("svg").length, text: root.textContent,
      missing: uses.some(use => !root.ownerDocument.getElementById(use.getAttribute("href")?.slice(1) || "")),
      letters: Array.from(root.querySelectorAll("svg[data-xee-formel] path"))
        .map(p => Number(p.getAttribute("transform")?.match(/translate\(([-.\d]+)/)?.[1])),
      forbidden: root.querySelectorAll("script, image, iframe, foreignObject, a, [href]:not([href^='#']), [src], [onclick], [onload], [onerror]").length,
      external: /(?:url\(\s*['"]?\s*https?:|@import\s)/i.test(source),
      formel: root.querySelectorAll("svg[data-xee-formel]").length,
      invalid: source.includes("#c92a2a"), purple: /#6741d9|rgb\(103,\s*65,\s*217\)/i.test(source),
    }
  }, note.fileId)
  expect(svg.mime).toBe("image/svg+xml")
  expect(svg.prefix).toMatch(/^data:image\/svg\+xml/)
  expect(svg.tag).toBe("svg")
  expect(svg.width).toBeGreaterThan(0)
  expect(svg.height).toBeGreaterThan(0)
  expect(svg.forbidden).toBe(0)
  expect(svg.external).toBe(false)
  expect(svg.missing).toBe(false)
  return svg
}

test("Native T keeps Markdown and TeX literally, including style, size, editing and export", async ({ page }) => {
  await page.mouse.click(320, 760)
  await page.keyboard.press("t")
  await page.mouse.move(510, 385)
  await expect(placementLabel(page)).toBeHidden()
  await page.mouse.click(510, 385)
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText("普通文字 $\\fr")
  await expect(editor(page)).toHaveValue("普通文字 $\\fr")
  await expect(completion(page)).toHaveCount(0)
  await page.keyboard.press("Control+a")
  const text = "**原文** " + mixed + " \\emph{word}"
  await insertAndFinish(page, text)
  await expect(page.locator(".xee-math-layer, .xee-scene-slice, .xee-math")).toHaveCount(0)
  expect((await scene(page)).elements).toHaveLength(1)
  await page.mouse.click(535, 395)
  const style = page.getByRole("region", { name: "选定形状操作" })
  await style.getByRole("button", { name: "#e03131", exact: true }).click()
  await style.getByTitle("大", { exact: true }).click()
  const file = JSON.parse((await exportFile(page)).toString())
  expect(file.elements[0]).toMatchObject({ type: "text", text, originalText: text, strokeColor: "#e03131", fontSize: 28 })
  expect(file.elements[0].customData).toBeUndefined()
  expect(Object.keys(file.files || {})).toEqual([])
  await page.mouse.dblclick(535, 395)
  await expect(editor(page)).toHaveValue(text)
  await page.keyboard.press("Control+a")
  await insertAndFinish(page, integral)
  expect((await scene(page)).elements[0]).toMatchObject({ type: "text", text: integral })
  await expect(page.locator(".xee-math-layer, .xee-scene-slice, .xee-math")).toHaveCount(0)
})

async function openStandardTools(page: Page) {
  await tools(page).click()
  await expect(page.locator(".xee-choices").getByRole("button")).toHaveText(["Markdown", "雷达图", "标注模式"])
}

test("Selecting native text leaves the menu unchanged and Markdown creates a separate note", async ({ page }) => {
  await typeText(page, mixed)
  await page.mouse.click(530, 396)
  await expect.poll(async () => (await scene(page)).elements[0].selected).toBe(true)
  const [original] = await allRecords(page)
  expect(original).toMatchObject({ type: "text", text: mixed })
  await openStandardTools(page)
  await button(page, "Markdown").click()
  await page.mouse.click(420, 555)
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue("")
  const note = await submit(page, integral)
  expect(note.id).not.toBe(original.id)
  expect((await inspectSvg(page, note)).equations).toBe(1)
  expect((await scene(page)).elements).toHaveLength(2)
  expect((await allRecords(page)).find(e => e.id === original.id)).toEqual(original)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.map(e => e.text)).toEqual([mixed])
  await page.keyboard.press("Control+Shift+z")
  await committed(page, integral)
  expect((await allRecords(page)).find(e => e.id === original.id)).toEqual(original)
})

test("Complete Markdown math commands with nested arguments and undo", async ({ page }) => {
  const editor = await beginCommand(page)
  const list = completion(page)
  await page.keyboard.insertText("条件 *成立* $\\")
  await expect(list.getByRole("option")).toHaveCount(6)
  await expect(list.locator("[role=option] > span:not(.xee-completion-preview)")).toHaveCount(0)
  await expect(page.locator(".xee-completion footer, .xee-completion kbd")).toHaveCount(0)
  await page.keyboard.insertText("fr")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\frac 分数")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("\\sq")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("x")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("2")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("$")
  const source = "条件 *成立* $\\frac{\\sqrt{x}}{2}$"
  await expect(editor).toHaveValue(source)
  await page.mouse.click(390, 720)
  const note = await committed(page, source)
  expect((await inspectSvg(page, note)).equations).toBe(1)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await page.keyboard.press("Control+Shift+z")
  await committed(page, source)
})

test("Continue a formula after a fraction and restore native indentation", async ({ page }) => {
  const editor = await beginCommand(page)
  await page.keyboard.insertText("结果。")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.insertText("\\fr")
  await expect(completion(page)).toBeVisible()
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("1")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("2")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("+1+\\sq")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("x")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("-3")
  const source = "结果$\\frac{1}{2}+1+\\sqrt{x}-3$。"
  await expect(editor).toHaveValue(source)
  expect(await editor.evaluate((node: HTMLTextAreaElement) => node.selectionStart)).toBe(source.lastIndexOf("$"))
  await page.keyboard.press("Tab")
  await expect(editor).toHaveValue("    " + source)
  await page.keyboard.press("Shift+Tab")
  await expect(editor).toHaveValue(source)
})

test("Accept Markdown suggestions with Enter and submit the source with Ctrl+Enter", async ({ page }) => {
  const editor = await beginCommand(page)
  const list = completion(page)
  await editor.dispatchEvent("compositionstart")
  await page.keyboard.insertText("说明 $\\al")
  await expect(list).toBeHidden()
  await editor.dispatchEvent("compositionend")
  await page.keyboard.insertText("p")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\alpha 阿尔法")
  await page.keyboard.press("Enter")
  await expect(list).toBeHidden()
  await expect(editor).toBeFocused()
  await page.keyboard.insertText("$")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("\\fr")
  await expect(list).toBeVisible()
  const source = "说明 $\\alpha$\n\\fr"
  await expect(editor).toHaveValue(source)
  await page.keyboard.press("Control+Enter")
  await committed(page, source)
  await expect(list).toBeHidden()
})

test("Position suggestions near edges and dismiss without submitting", async ({ page }) => {
  const editor = await beginCommand(page, 1160, 670)
  const list = completion(page)
  await page.keyboard.insertText("示例\n$\\")
  await expect(list).toBeVisible()
  const box = (await list.boundingBox())!
  expect(box.x + box.width).toBeLessThan(1440)
  expect(box.y + box.height).toBeLessThan(695)
  await page.keyboard.press("Escape")
  await expect(list).toBeHidden()
  await expect(editor).toBeFocused()
  await page.keyboard.insertText("alp")
  await list.getByRole("option", { name: /^\\alpha / }).click()
  await expect(editor).toHaveValue("示例\n$\\alpha")
  await expect(editor).toBeFocused()
  await page.keyboard.press("Control+z")
  await expect(editor).toHaveValue("示例\n$\\alp")
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText("a\\\\")
  await expect(list).toBeHidden()
  await page.keyboard.press("Tab")
  await expect(editor).toHaveValue("    a\\\\")
  await page.keyboard.press("Escape")
  await expect(editor).toBeHidden()
  await beginCommand(page)
  await page.keyboard.insertText("one\n中文 $\\fr")
  await expect(list).toBeVisible()
  const offset = async () => (await list.boundingBox())!.x - (await editor.boundingBox())!.x
  const first = await offset()
  expect(first).toBeGreaterThan(30)
  await page.keyboard.press("Control+=")
  await expect.poll(offset).toBeGreaterThan(first + 3)
})

async function checkSourceCaption(page: Page, input: ReturnType<typeof editor>, text: string) {
  const caption = page.getByTestId("source-caption")
  await expect(input).toBeFocused()
  await expect(caption).toBeVisible()
  await expect(caption).toHaveText(text)
  await expect(caption).toHaveCSS("pointer-events", "none")
  await expect(caption).toHaveCSS("font-family", /Excalifont.*Xiaolai/i)
  await expect(placementLabel(page)).toHaveCount(0)
  const fieldBox = (await input.boundingBox())!
  const labelBox = (await caption.boundingBox())!
  const gap = fieldBox.y - labelBox.y - labelBox.height
  expect(Math.abs(fieldBox.x - labelBox.x)).toBeLessThanOrEqual(5)
  expect(gap).toBeGreaterThanOrEqual(3)
  expect(gap).toBeLessThanOrEqual(14)
}

test("Radar source caption only accompanies the multiline editor", async ({ page }) => {
  const caption = page.getByTestId("source-caption")
  await armChart(page)
  await hoverRadar(page, { x: 510, y: 385 })
  await expect(caption).toHaveCount(0)
  await dragCenteredChart(page)
  await expect(caption).toHaveCount(0)
  const initial = await scene(page)
  const label = labelCenter(initial, 0)
  await page.mouse.click(label.x, label.y)
  await expect(field(page, "原位修改名称 1")).toBeFocused()
  await expect(caption).toHaveCount(0)
  await page.keyboard.press("Escape")
  const c = member(initial, "axis", 0).points[0]
  const point = view(initial, { x: c.x + 30, y: c.y + 25 })
  const input = batch(page)
  await page.mouse.dblclick(point.x, point.y)
  await checkSourceCaption(page, input, "雷达图")
  await input.fill("A 90\nB 80\nC 70")
  await input.press("Control+Enter")
  await expect(input).toBeHidden()
  await expect(caption).toHaveCount(0)
  await page.mouse.dblclick(point.x, point.y)
  await checkSourceCaption(page, input, "雷达图")
  await input.press("Escape")
  await expect(caption).toHaveCount(0)
})

test("Markdown source caption follows source editing and leaves native text alone", async ({ page }) => {
  const caption = page.getByTestId("source-caption")
  await tools(page).click()
  await button(page, "Markdown").click()
  await page.mouse.move(510, 385)
  await expect(caption).toHaveCount(0)
  await page.mouse.click(510, 385)
  await checkSourceCaption(page, editor(page), "Markdown")
  const note = await submit(page, mixed)
  await expect(caption).toHaveCount(0)
  const point = await center(page, note)
  await page.mouse.click(point.x, point.y)
  await expect.poll(async () => markdown(await scene(page))[0].selected).toBe(true)
  await expect(caption).toHaveCount(0)
  await editNote(page, note)
  await checkSourceCaption(page, editor(page), "Markdown")
  await page.mouse.click(350, 730)
  await committed(page, mixed)
  await expect(caption).toHaveCount(0)
  await page.keyboard.press("t")
  await page.mouse.click(510, 555)
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText(mixed)
  await expect(editor(page)).toHaveValue(mixed)
  await expect(caption).toHaveCount(0)
  await page.keyboard.press("Control+Enter")
  await expect(caption).toHaveCount(0)
})

test("Reselecting native T while placing Markdown discards the pending markup with or without Escape", async ({ page }) => {
  for (const cancel of [false, true]) {
    await tools(page).click()
    await button(page, "Markdown").click()
    await expect.poll(() => activeTool(page)).toBe("text")
    await page.mouse.move(480, 364)
    await expect(placementLabel(page)).toHaveCount(0)
    if (cancel) {
      await page.keyboard.press("Escape")
      await expect.poll(() => activeTool(page)).toBe("selection")
    }
    await page.keyboard.press("t")
    await expect.poll(() => activeTool(page)).toBe("text")
    await page.mouse.click(505, cancel ? 520 : 390)
    await expect(editor(page)).toBeFocused()
    await insertAndFinish(page, "**plain**")
    const { elements } = await scene(page)
    expect(elements).toHaveLength(cancel ? 2 : 1)
    for (const el of elements) {
      expect(el).toMatchObject({ type: "text", text: "**plain**" })
      expect(el.meta).toBeUndefined()
    }
  }
})

test("Markdown placement, editing and reopening stay free of floating controls", async ({ page }) => {
  const floating = page.locator(".xee-md-strip").or(button(page, "完成编辑"))
  await tools(page).click()
  await button(page, "Markdown").click()
  await expect.poll(() => activeTool(page)).toBe("text")
  await page.mouse.move(510, 385)
  await expect(placementLabel(page)).toHaveCount(0)
  await expect(radarGhost(page)).toBeHidden()
  expect(await allRecords(page)).toHaveLength(0)
  await expect(floating).toHaveCount(0)
  await page.mouse.click(510, 385)
  await expect(editor(page)).toBeFocused()
  await expect(placementLabel(page)).toBeHidden()
  await page.keyboard.insertText(mixed)
  await expect(editor(page)).toHaveValue(mixed)
  await expect(floating).toHaveCount(0)
  await page.mouse.click(355, 745)
  const first = await committed(page, mixed)
  await expect(floating).toHaveCount(0)
  await editNote(page, first)
  await expect(floating).toHaveCount(0)
  const revised = await submit(page, integral)
  expect(revised.id).toBe(first.id)
  await expect(floating).toHaveCount(0)
})

test("Store one SVG per Markdown note and restore the exact source across edits and undo", async ({ page }) => {
  const first = await createNote(page, mixed)
  expect((await scene(page)).elements).toHaveLength(1)
  const svg = await inspectSvg(page, first)
  expect(svg.equations).toBe(2)
  expect(svg.shapes.length).toBeGreaterThanOrEqual(5)
  await editNote(page, first)
  const revised = "## 面积\n\n" + mixed + "\n\n- **例子**\n- *中文*"
  const second = await submit(page, revised)
  expect(second.fileId).not.toBe(first.fileId)
  expect(second.height).toBeGreaterThan(first.height)
  expect((await scene(page)).elements).toHaveLength(1)
  await page.keyboard.press("Control+z")
  const restored = await committed(page, mixed)
  expect(restored.fileId).toBe(first.fileId)
  await page.keyboard.press("Control+Shift+z")
  const redone = await committed(page, revised)
  expect(redone.fileId).toBe(second.fileId)
  await editNote(page, redone)
  const third = await submit(page, integral)
  expect(third.width).toBeLessThan(240)
  expect(third.height).toBeGreaterThan(30)
  expect((await inspectSvg(page, third)).equations).toBe(1)
  const p = await center(page, third)
  await page.mouse.click(p.x, p.y)
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await page.keyboard.press("Control+z")
  await committed(page, integral)
})

test("Move, resize, pan and zoom a Markdown note, then edit the duplicate independently", async ({ page }) => {
  const original = await createNote(page, "# Title\n\n" + mixed)
  await page.mouse.click(330, 760)
  const from = await center(page, original)
  await drag(page, from, { x: from.x + 80, y: from.y + 60 })
  const s = await scene(page)
  const moved = markdown(s)[0]
  expect(moved.x).toBeCloseTo(original.x + 80, 0)
  expect(moved.y).toBeCloseTo(original.y + 60, 0)
  expect(moved.fileId).toBe(original.fileId)
  const corner = view(s, { x: moved.x + moved.width, y: moved.y + moved.height })
  await drag(page, { x: corner.x + 4, y: corner.y + 4 }, { x: corner.x + 80, y: corner.y + 24 })
  await expect.poll(async () => markdown(await scene(page))[0].width).toBeGreaterThan(original.width)
  const resized = markdown(await scene(page))[0]
  expect(resized.width / resized.height).toBeCloseTo(original.width / original.height, 1)
  await page.keyboard.press("Control+d")
  await expect.poll(() => sources(page)).toEqual([original.meta!.source, original.meta!.source])
  const copy = markdown(await scene(page)).find(n => n.selected)!
  expect(copy.id).not.toBe(original.id)
  const p = await center(page, copy)
  await drag(page, p, { x: p.x, y: p.y - 175 })
  await page.mouse.move(p.x, p.y - 175)
  await page.mouse.wheel(0, 60)
  await expect.poll(async () => (await scene(page)).scrollY).not.toBe(s.scrollY)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -90)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeGreaterThan(s.zoom)
  const next = markdown(await scene(page)).find(n => n.id === copy.id)!
  await editNote(page, next)
  const revised = await submit(page, "# Title\n\n" + mixed.replace("2r", "3r"))
  expect(revised.fileId).not.toBe(original.fileId)
  const unchanged = markdown(await scene(page)).find(n => n.id === original.id)!
  expect(unchanged).toMatchObject({ fileId: original.fileId, meta: original.meta, width: resized.width, height: resized.height })
})

test("Open Markdown files in a fresh extension instance and an unextended 0.18.1 editor", async ({ page, browser, baseURL }) => {
  await typeText(page, mixed, 290, 235)
  const note = await createNote(page, "# 手绘 Markdown\n\n" + integral)
  const source = note.meta!.source!
  const data = await exportFile(page)
  const file = JSON.parse(data.toString())
  expect(file.type).toBe("excalidraw")
  expect(file.elements.map((e: Note) => e.type)).toEqual(["text", "image"])
  expect(file.elements[0]).toMatchObject({ text: mixed, originalText: mixed })
  expect(file.elements[0].customData).toBeUndefined()
  expect(file.elements[1].customData.excalidrawExtensions).toEqual(note.meta)
  expect(Object.keys(file.files)).toEqual([note.fileId])
  expect(file.files[note.fileId!]).toMatchObject({ mimeType: "image/svg+xml", dataURL: expect.stringMatching(/^data:image\/svg\+xml/) })
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await committed(page, source)
  for (const plain of [true, false]) {
    const fresh = await browser.newPage({ baseURL, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
    await fresh.route("**/*", route =>
      new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
    try {
      await open(fresh, plain)
      expect((await scene(fresh)).elements).toHaveLength(0)
      await loadFile(fresh, data)
      const restored = await committed(fresh, source)
      expect(restored.fileId).toBe(note.fileId)
      expect((await inspectSvg(fresh, restored)).equations).toBe(1)
      const s = await scene(fresh)
      const pos = view(s, restored)
      const clip = { ...pos, width: restored.width * s.zoom, height: restored.height * s.zoom }
      await expect.poll(async () => (await inkOnGreen(fresh, clip)).ink).toBeGreaterThan(100)
      if (plain) {
        await expect(tools(fresh)).toHaveCount(0)
        const p = await center(fresh, restored)
        await fresh.mouse.click(p.x, p.y)
        await expect.poll(async () => markdown(await scene(fresh))[0].selected).toBe(true)
      } else {
        await editNote(fresh, restored)
        await submit(fresh, "## 重新打开\n\n" + mixed)
        expect((await scene(fresh)).elements[0].text).toBe(mixed)
      }
    } finally {
      await fresh.close()
    }
  }
})

test("Export a live Markdown edit as native text and resume the draft after import", async ({ page }) => {
  const first = await createNote(page, mixed)
  await editNote(page, first)
  const draft = "## 草稿\n\n**更新** $x^2$"
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText(draft)
  await expect.poll(async () => (await scene(page)).elements[0].text).toBe(draft)
  const bytes = await exportFile(page)
  const file = JSON.parse(bytes.toString())
  expect(file.elements).toHaveLength(1)
  expect(file.elements[0]).toMatchObject({
    type: "text", originalText: draft,
    customData: { excalidrawExtensions: { kind: "markdown", schemaVersion: 1, role: "source" } },
  })
  expect(Object.keys(file.files)).toHaveLength(0)
  await loadFile(page, bytes)
  const restored = (await scene(page)).elements[0]
  expect(restored.type).toBe("text")
  const corner = view(await scene(page), restored)
  await page.mouse.dblclick(corner.x + 14, corner.y + 10)
  await expect(editor(page)).toHaveValue(draft)
  const note = await submit(page, draft + " + 1")
  expect((await inspectSvg(page, note)).equations).toBe(1)
})

test("Read-only, locked images and unknown Markdown versions are inert", async ({ page }) => {
  const note = await createNote(page, mixed)
  const p = await center(page, note)
  const idle = async (locked = false) => {
    const before = (await allRecords(page)).find(e => e.id === note.id)
    await page.mouse.dblclick(p.x, p.y)
    // Draw treats a locked image as empty space and may start ordinary text.
    if (locked && await editor(page).count()) {
      await expect(editor(page)).toHaveValue("")
      await page.keyboard.press("Escape")
    }
    await expect(editor(page)).toHaveCount(0)
    expect((await allRecords(page)).find(e => e.id === note.id)).toEqual(before)
  }
  await button(page, "只读").click()
  await expect(tools(page)).toBeHidden()
  await idle()
  await button(page, "退出只读").click()
  await remoteUpdate(page, [note.id], { locked: true })
  await idle(true)
  await remoteUpdate(page, [note.id], { locked: false })
  const original = JSON.parse((await exportFile(page)).toString())
  for (const meta of [{ ...note.meta, schemaVersion: 99 }, { ...note.meta, source: 21 }, undefined]) {
    original.elements[0].customData.excalidrawExtensions = meta
    await loadFile(page, Buffer.from(JSON.stringify(original)))
    const image = (await scene(page)).elements[0]
    const c = await center(page, image)
    await page.mouse.click(c.x, c.y)
    expect(image.type).toBe("image")
    await expect(button(page, "印刷")).toHaveCount(0)
    expect((await scene(page)).elements[0].meta).toEqual(meta)
  }
})

test("Keep Markdown and math entirely offline, including unsafe and malformed input", async ({ page, context }) => {
  // Draw lazily loads each Xiaolai subset touched by its own textarea.
  await typeText(page, "普通文字重点斜体删除链接替代文字， abc 123 xyz", 295, 750)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", r => requests.push(r.url()))
  await context.setOffline(true)
  const source = [
    "# Markdown",
    "**重点**，*斜体*，~~删除~~，[链接](https://example.invalid/test)",
    "![替代文字](https://example.invalid/image.png)",
    '<img src="https://example.invalid/unsafe" onerror="alert(1)">',
    "$\\require{html}$，$\\includegraphics{https://example.invalid/img}$，$\\href{https://example.invalid}{x}$",
    "$\\frac{a+b}{c}$",
  ].join("\n\n")
  const note = await createNote(page, source, 400, 150)
  const svg = await inspectSvg(page, note)
  expect(svg.equations).toBe(1)
  expect(svg.invalid).toBe(true)
  await editNote(page, note)
  const fixed = await submit(page, "$x^2+y^2=z^2$")
  const result = await inspectSvg(page, fixed)
  expect(result.invalid).toBe(false)
  expect(result.shapes.length).toBeGreaterThanOrEqual(8)
  expect(requests).toEqual([])
})

test("Paste Markdown tables, checklists, code and a matrix, retaining line breaks and price literals", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const source = [
    "# 结果", "", "- [ ] 预算 $20 和 $30", "- [x] 核算", "",
    "| A | B |", "|---|---|", "| 1 | 2 |", "",
    "~~~js", "const literal = '$x$'", "~~~", "",
    "\\[", "\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix}", "\\]",
  ].join("\n")
  await beginCommand(page, 400, 155)
  await page.evaluate(text => navigator.clipboard.writeText(text), source)
  await page.keyboard.press("Control+v")
  await expect(editor(page)).toHaveValue(source)
  await page.keyboard.press("Control+Enter")
  const note = await committed(page, source)
  const svg = await inspectSvg(page, note)
  expect(svg.equations).toBe(1)
  expect(svg.invalid).toBe(false)
  expect(svg.height).toBeGreaterThan(180)
  await editNote(page, note)
})

test("Markdown keeps the standard menu and redraws legacy print notes only after editing", async ({ page }) => {
  const source = "$\\sqrt{\\textcolor{#6741d9}{\\pi}}$"
  const hand = await createNote(page, source)
  expect(hand.meta).toMatchObject({ options: { hand: true } })
  const svg = await inspectSvg(page, hand)
  expect(svg.purple).toBe(true)
  expect(svg.shapes).toHaveLength(2)
  const p = await center(page, hand)
  await page.mouse.click(p.x, p.y)
  await expect.poll(async () => markdown(await scene(page))[0].selected).toBe(true)
  await expect(page.locator(".xee-md-strip")).toHaveCount(0)
  await openStandardTools(page)
  await page.keyboard.press("Escape")

  // A legacy SVG is authoritative on import, even if its hand flag is false.
  const file = JSON.parse((await exportFile(page)).toString())
  const image = file.elements[0]
  const data = image.customData.excalidrawExtensions
  Object.assign(data.options, { hand: false, color: "#1971c2" })
  const oldSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="58" height="32" viewBox="0 0 58 32">' +
    '<text x="2" y="24" font-size="20" fill="#6741d9">√π</text></svg>'
  const preview = file.files[image.fileId]
  delete file.files[image.fileId]
  image.fileId = preview.id = "1234567890abcdef1234567890abcdef12345678"
  preview.dataURL = "data:image/svg+xml;base64," + Buffer.from(oldSvg).toString("base64")
  file.files[image.fileId] = preview
  await loadFile(page, Buffer.from(JSON.stringify(file)))
  const legacy = markdown(await scene(page))[0]
  expect(legacy).toMatchObject({ id: hand.id, fileId: image.fileId, meta: data })
  const point = await center(page, legacy)
  await page.mouse.click(point.x, point.y)
  await expect.poll(async () => markdown(await scene(page))[0].selected).toBe(true)
  await openStandardTools(page)
  await page.keyboard.press("Escape")
  const unchanged = JSON.parse((await exportFile(page)).toString())
  expect(unchanged.elements[0].customData.excalidrawExtensions).toEqual(data)
  expect(unchanged.files[image.fileId].dataURL).toBe(preview.dataURL)

  // Submitting identical source must still redraw a print preview.
  await editNote(page, legacy)
  await page.keyboard.press("Control+Enter")
  const updated = await committed(page, source)
  expect(updated.id).toBe(legacy.id)
  expect(updated.fileId).not.toBe(legacy.fileId)
  expect(updated.meta).toMatchObject({ options: { ...data.options, hand: true } })
  const rendered = await inspectSvg(page, updated)
  expect(rendered.purple).toBe(true)
  expect(rendered.shapes).toEqual(svg.shapes)
  await editNote(page, updated)
})

test("Preserve handwritten pi and distinguish variant letters in the saved SVG", async ({ page }) => {
  const source = "$\\pi + π + \\frac{\\pi}{2} + e^{i\\pi} + \\Pi + \\varpi$"
  const note = await createNote(page, source)
  const { shapes } = await inspectSvg(page, note)
  expect(shapes.filter(d => d === shapes[0])).toHaveLength(4)
  expect(new Set([shapes[0], shapes.at(-3), shapes.at(-1)]).size).toBe(3)
  await editNote(page, note)
})

test("Preserve CJK and separate adjacent letters in Markdown math", async ({ page }) => {
  const source = "中文 $\\text{面积 sdf}=\\pi r^2$，测试 $\\text{sdf}$"
  const note = await createNote(page, source)
  const svg = await inspectSvg(page, note)
  expect(svg.equations).toBe(2)
  expect(svg.text).toContain("面积")
  expect(svg.letters).toHaveLength(3)
  const [s, d, f] = svg.letters
  expect(d - s).toBeGreaterThan(0)
  expect(f - d).toBeGreaterThan(0)
  await editNote(page, note)
})

test("Render and edit Markdown math without WebAssembly", async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(window, "WebAssembly", { value: undefined }))
  const note = await createNote(page, integral)
  const svg = await inspectSvg(page, note)
  expect(svg.equations).toBe(1)
  expect(svg.formel).toBe(0)
  expect(svg.shapes.length).toBeGreaterThan(2)
  await editNote(page, note)
})

test("Create and edit charts with mixed text offline", async ({ page, context }) => {
  await typeText(page, "准确率时效性鲁棒性资源效率覆盖度预测能力面积是 0123456789", 280, 105)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await context.setOffline(true)
  await insert(page)
  await startVertexDrag(page, 1, 50)
  await expect(page.locator(".xee-preview svg")).toHaveCount(1)
  await page.mouse.up()
  await checkVertex(page, 1, 50)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  const note = await createNote(page, "面积是 $\\pi r^2$", 285, 180)
  expect((await inspectSvg(page, note)).shapes).toHaveLength(3)
  expect(requests).toEqual([])
})

async function inkOnGreen(page: Page, clip = { x: 480, y: 285, width: 130, height: 54 }) {
  const shot = await page.screenshot({ clip })
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }))
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")!
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data
    image.close()
    let ink = 0, white = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 120 && pixels[i + 1] < 120) ink++
      if (pixels[i] > 230 && pixels[i + 2] > 230) white++
    }
    return { ink, white }
  }, [...shot])
}

test.describe("Fractional display scaling", () => {
  test.use({ deviceScaleFactor: 1.5 })
  test("Composite the scene once across both edges of a formula", async ({ page }) => {
    const note = await createNote(page, "$\\sqrt{d}\\qquad\\qquad\\qquad\\sqrt{d}$", 544, 340)
    expect((await inspectSvg(page, note)).equations).toBe(1)
    const middle = await center(page, note)
    const left = Math.round(middle.x) - 14
    const top = Math.round(middle.y)
    await page.mouse.click(360, 730)
    await page.keyboard.press("p")
    await page.evaluate(() => {
      const api = (window as TestWindow).__draw!
      api.updateScene({ appState: { currentItemStrokeColor: "#1e1e1e", currentItemStrokeWidth: 4 } })
    })
    await drag(page, { x: left, y: 269 }, { x: left, y: 443 })
    await annotate(page)
    await button(page, "荧光笔").click()
    await drag(page, { x: left + 28, y: 269 }, { x: left + 28, y: 443 })
    await page.mouse.move(950, 730)
    for (const shift of [0, 1, 2]) {
      await page.evaluate(([shift, left, top]) => {
        const api = (window as TestWindow).__draw!
        api.updateScene({ appState: {
          zoom: { value: 5 } as ReturnType<typeof api.getAppState>["zoom"],
          scrollX: 700 / 5 - left, scrollY: (400 + shift) / 5 - top,
        } })
      }, [shift, left, top])
      expect(note.height * (await scene(page)).zoom).toBeGreaterThan(100)
      // Sample continuously through both boundaries. A partially clipped
      // white background used to turn #1e1e1e into #565656 on a single row.
      const shot = await page.screenshot({ clip: { x: 680, y: 220, width: 180, height: 320 } })
      const bands = await page.evaluate(async bytes => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }))
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!
        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()
        return [20, 160].map(x => {
          const column = ctx.getImageData(x * devicePixelRatio, 0, 1, ctx.canvas.height).data
          let delta = 0
          for (let i = 4; i < column.length; ++i) delta = Math.max(delta, Math.abs(column[i] - column[i % 4]))
          return { rgb: [...column.slice(0, 3)], delta }
        })
      }, [...shot])
      expect(bands[0].rgb).toEqual([30, 30, 30])
      expect(bands[1].rgb[2]).toBeLessThan(200)
      expect(bands[0].delta).toBe(0)
      expect(bands[1].delta).toBeLessThanOrEqual(1)
    }
  })
})

test("Match native pen and annotation tips across a transparent Markdown image", async ({ page, context }) => {
  const note = await createNote(page, mixed, 500, 360)
  expect((await inspectSvg(page, note)).equations).toBe(2)
  await page.mouse.click(360, 720)
  await page.keyboard.press("p")
  await page.evaluate(() => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ appState: { currentItemStrokeWidth: 4, currentItemStrokeColor: "#e03131" } })
  })
  const line = async (x: number, y: number, endX: number, endY: number, steps: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(endX, endY, { steps })
    await page.mouse.up()
  }
  await line(450, 379, 730, 379, 14)
  await line(565, 329, 689, 388, 6)
  await annotate(page)
  await inkInspector(page).getByTitle("特粗", { exact: true }).click()
  await line(670, 430, 585, 386, 5)
  await page.mouse.move(910, 710)
  // A file round trip clears lastCommittedPoint, which would mask the bug.
  // Send the live elements unchanged to a second, unextended editor.
  const strokes = await page.evaluate(() => (window as TestWindow).__draw!.getSceneElements()
    .filter(e => e.type === "freedraw"))
  expect(strokes).toHaveLength(3)
  expect(strokes.every(e => e.lastCommittedPoint)).toBe(true)
  const native = await context.newPage()
  await open(native, true)
  await native.evaluate(elements => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ elements, captureUpdate: "NEVER" })
  }, strokes)
  async function capture(target: Page, z: number, offset: number) {
    await target.evaluate(async ([z, offset]) => {
      const api = (window as TestWindow).__draw!
      api.updateScene({ appState: {
        zoom: { value: z } as ReturnType<typeof api.getAppState>["zoom"],
        scrollX: 650 / z - 650, scrollY: 400 / z - 400 + offset,
      } })
      await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    }, [z, offset])
    return [...await target.screenshot({ clip: { x: 455, y: 295, width: 425, height: 264 } })]
  }
  for (const [z, offset] of [[2.7, 16.7], [3.3, 24.37]]) {
    const images = [await capture(native, z, offset), await capture(page, z, offset)]
    expect(await sources(page)).toEqual([mixed])
    const result = await page.evaluate(async images => {
      const [plain, mixed] = await Promise.all(images.map(async bytes => {
        const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }))
        const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!
        ctx.drawImage(bmp, 0, 0)
        bmp.close()
        return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data
      }))
      let red = 0, missing = 0
      for (let i = 0; i < plain.length; i += 4) {
        if (plain[i] < 210 || plain[i + 1] > 55 || plain[i + 2] > 55) continue
        red++
        if (mixed[i] < 160 || mixed[i + 1] > 114 || mixed[i + 2] > 114) missing++
      }
      return { red, missing }
    }, images)
    expect(result.red).toBeGreaterThan(15000)
    expect(result.missing).toBeLessThan(12)
  }
  await native.close()
})

test("Check compositing pixels, stacking order and undo without requests", async ({ page, context }) => {
  const note = await createNote(page, integral, 480, 285)
  await page.mouse.click(330, 760)
  const top = view(await scene(page), note)
  const clip = { ...top, width: note.width, height: note.height }
  const pixels = () => inkOnGreen(page, clip)
  await page.evaluate(() => (window as TestWindow).__draw!.updateScene({
    appState: { currentItemBackgroundColor: "#b2f2bb", currentItemFillStyle: "solid", currentItemRoughness: 0 },
  }))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await context.setOffline(true)
  await page.keyboard.press("r")
  await drag(page, { x: top.x - 22, y: top.y - 24 }, { x: top.x + note.width + 25, y: top.y + note.height + 25 })
  await expect.poll(() => pixels()).toEqual({ ink: 0, white: 0 })
  await page.keyboard.press("Control+Shift+BracketLeft")
  await expect.poll(async () => (await pixels()).ink).toBeGreaterThan(100)
  expect((await pixels()).white).toBe(0)
  await page.keyboard.press("Control+Shift+BracketRight")
  await expect.poll(() => pixels()).toEqual({ ink: 0, white: 0 })
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await pixels()).ink).toBeGreaterThan(100)
  expect(requests).toEqual([])
})

test("Search, preview and copy offline without consuming native help keys", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-write", "clipboard-read"])
  await typeText(page, "普通文字")
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", r => requests.push(r.url()))
  await context.setOffline(true)
  const openHelp = button(page, "扩展帮助")
  const dialog = page.getByRole("dialog", { name: "扩展帮助" })
  const before = await allRecords(page)
  await openHelp.click()
  await expect(dialog).not.toContainText(/点击示例复制|按 T 点击画布/)
  await expect(dialog.getByRole("status")).toBeHidden()
  const release = dialog.getByText("v" + pkg.version, { exact: true })
  const repo = dialog.getByText("github.com/CharacteristicPolynomial/excalidraw-extensions")
  await expect(release).toBeVisible()
  await expect(repo).toBeVisible()
  const box = (await dialog.boundingBox())!
  const left = (await release.boundingBox())!
  const right = (await repo.boundingBox())!
  expect(left.x - box.x).toBeLessThan(25)
  expect(box.x + box.width - right.x - right.width).toBeLessThan(25)
  expect(box.y + box.height - left.y - left.height).toBeLessThan(16)
  expect(Math.abs(left.y - right.y)).toBeLessThan(2)
  await expect(dialog.locator("a")).toHaveCount(0)
  const query = dialog.getByRole("searchbox")
  await query.fill("斜体")
  const emphasis = dialog.getByRole("button", { name: "复制 *重点 Focus*", exact: true })
  await expect(emphasis.locator(".xee-example img")).toBeVisible()
  await emphasis.click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("*重点 Focus*")
  await query.fill("积分")
  await expect(dialog.locator(".xee-example img").first()).toBeVisible()
  await query.fill("\\text")
  await dialog.getByRole("button", { name: "复制 $\\text{测试 sdf}+1$" }).click()
  await expect(dialog.getByRole("status")).toHaveText("已复制")
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("$\\text{测试 sdf}+1$")
  await button(page, "符号表").click()
  while (await button(page, "显示更多").count()) await button(page, "显示更多").click()
  await expect(dialog.locator(".xee-example")).toHaveCount(483)
  await query.fill("infty")
  await expect(dialog.getByRole("button", { name: "复制 $\\infty$", exact: true }).locator(".xee-example img")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  expect(await allRecords(page)).toEqual(before)
  expect(requests).toEqual([])
  await context.setOffline(false)
  await page.mouse.click(1404, 866)
  await expect.poll(() => page.evaluate(() => (window as TestWindow).__draw!.getAppState().openDialog?.name)).toBe("help")
})

test("Language changes preserve the chart, edits and undo history", async ({ page }) => {
  const initial = await insert(page)
  await dragVertex(page, 1, 61)
  await checkVertex(page, 1, 61)
  const before = await allRecords(page)
  const language = page.locator(".demo-language")
  for (const code of ["en", "zh-TW", "ja-JP"] as const) {
    const m = locales[code]
    await language.selectOption(code)
    await expect(page.locator("html")).toHaveAttribute("lang", code)
    await expect(button(page, m.tools)).toBeVisible()
    await expect(page.getByLabel(m.batch, { exact: true })).toHaveCount(0)
    await button(page, m.tools).click()
    await expect(button(page, m.radar)).toBeVisible()
    await expect(page.locator(".xee-choices select, .xee-choices input")).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(handle(page, 1)).toHaveAccessibleName("维度2 61")
    expect((await scene(page)).id).toBe(initial.id)
    expect(await allRecords(page)).toEqual(before)
    await button(page, m.help).click()
    const dialog = page.getByRole("dialog", { name: m.help })
    await dialog.getByRole("searchbox").fill(m.integral)
    await expect(dialog.locator(".xee-example img").first()).toBeVisible()
    await button(page, m.closeHelp).click()
  }
  await handle(page, 0).click()
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await page.reload()
  await expect(button(page, locales["ja-JP"].tools)).toBeVisible()
})

test("Localized suggestions, validation and new chart data follow the canvas language", async ({ page }) => {
  for (const code of ["en", "zh-TW", "ja-JP", "zh-CN"] as const) {
    const m = locales[code]
    await page.locator(".demo-language").selectOption(code)
    await button(page, m.tools).click()
    await button(page, m.radar).click()
    await expect.poll(() => activeTool(page)).toBe("custom")
    await dragCenteredChart(page, m)
    const input = await editData(page, m.batch)
    await expect(page.getByTestId("source-caption")).toHaveText(m.radar)
    await input.fill("A 200")
    await expect(page.getByRole("alert")).toContainText(m.integer)
    await input.press("Escape")
    await editData(page, m.batch)
    await input.press("Control+Home")
    await page.keyboard.insertText("\\fr")
    await expect(page.getByRole("listbox", { name: m.complete })).toHaveCount(0)
    await input.press("Escape")
    await page.mouse.click(310, 730)
    await button(page, m.tools).click()
    await button(page, "Markdown").click()
    await page.mouse.click(310, 145 + 85 * ["en", "zh-TW", "ja-JP", "zh-CN"].indexOf(code))
    await expect(editor(page)).toBeFocused()
    await expect(page.getByTestId("source-caption")).toHaveText(m.markdown)
    await page.keyboard.insertText("\\fr")
    await expect(page.getByRole("listbox", { name: m.complete }).getByRole("option", { selected: true })).toHaveAccessibleName("\\frac " + m.fraction)
    await page.keyboard.press("Escape")
    await page.keyboard.press("Control+a")
    await page.keyboard.press("Backspace")
    await page.keyboard.press("Control+Enter")
    await expect(editor(page)).toHaveCount(0)
  }
})

test("An empty Markdown edit deletes the note and undo restores the original SVG", async ({ page }) => {
  await beginCommand(page)
  await page.keyboard.press("Control+Enter")
  await expect(editor(page)).toHaveCount(0)
  expect((await scene(page)).elements).toHaveLength(0)
  const original = await createNote(page, mixed)
  await editNote(page, original)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Backspace")
  await expect(editor(page)).toHaveValue("")
  await page.keyboard.press("Control+Enter")
  await expect(editor(page)).toHaveCount(0)
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await page.keyboard.press("Control+z")
  const restored = await committed(page, mixed)
  expect(restored.fileId).toBe(original.fileId)
  expect((await inspectSvg(page, restored)).equations).toBe(2)
  await editNote(page, restored)
})

test("Repeatedly inspecting Markdown source reuses the same image file", async ({ page }) => {
  const original = await createNote(page, "# 结论\n\n" + integral)
  for (const finish of ["Control+Enter", "blur", "Control+Enter"]) {
    await editNote(page, original)
    if (finish === "blur") await page.mouse.click(355, 745)
    else await page.keyboard.press(finish)
    const note = await committed(page, original.meta!.source!)
    expect(note).toMatchObject({
      id: original.id, fileId: original.fileId, width: original.width, height: original.height,
      x: original.x, y: original.y, meta: original.meta,
    })
    const files = await page.evaluate(() => Object.keys((window as TestWindow).__draw!.getFiles()))
    expect(files).toEqual([original.fileId])
  }
})

test("Native style controls update Markdown color and size without changing the source", async ({ page }) => {
  const original = await createNote(page, mixed)
  await editNote(page, original)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  await inspector.getByRole("button", { name: "#e03131", exact: true }).click()
  await inspector.getByTitle("大", { exact: true }).click()
  await expect(editor(page)).toHaveValue(mixed)
  await editor(page).press("Control+Enter")
  const updated = await committed(page, mixed)
  expect(updated.meta).toMatchObject({ options: { color: "#e03131", fontSize: 28 } })
  expect(updated.fileId).not.toBe(original.fileId)
  expect(updated.width).toBeGreaterThan(original.width)
  expect(updated.height).toBeGreaterThan(original.height)
  const color = await page.evaluate(id => {
    const file = (window as TestWindow).__draw!.getFiles()[id!]
    const xml = atob(file.dataURL.slice(file.dataURL.indexOf(",") + 1))
    return new DOMParser().parseFromString(xml, "image/svg+xml").documentElement.getAttribute("color")
  }, updated.fileId)
  expect(color).toBe("#e03131")
  await editNote(page, updated)
  expect((await scene(page)).elements[0].fontSize).toBe(28)
})

test("Wrap long Markdown source in the native editor without adding hard breaks", async ({ page }) => {
  const source = "## 评估\n\n精确率 $P=\\dfrac{54}{54+6}=\\textcolor{#1971c2}{90\\%}$"
  const original = await createNote(page, source)
  await editNote(page, original)
  const box = (await editor(page).boundingBox())!
  expect(box.width).toBeLessThanOrEqual(Math.max(original.width, 320) + 2)
  await editor(page).press("Control+End")
  await page.keyboard.insertText("。")
  await editor(page).press("Control+Enter")
  const modified = await committed(page, source + "。")
  await editNote(page, modified)
})
