import { expect, test, type Page } from "@playwright/test"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

type TestWindow = Window & { __draw?: ExcalidrawImperativeAPI }
type Point = { x: number; y: number }
type Metadata = {
  role: string
  index: number
  config?: {
    dims: { name: string; value: number }[]
    fill: string; levels: number; color: string; showValues: boolean
  }
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const handle = (page: Page, index = 0) => page.getByTestId(`radar-handle-${index}`)
const handles = (page: Page) => page.getByTestId(/^radar-handle-\d+$/)
const field = (page: Page, label: string) =>
  page.getByRole("form", { name: "编辑雷达图" }).getByLabel(label, { exact: true })

async function open(page: Page, plain = false) {
  await page.goto(plain ? "/?plain=1&e2e=1" : "/?e2e=1")
  await ready(page)
  if (!plain) await expect(button(page, "增强工具")).toBeEnabled()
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
    const { scrollX, scrollY, offsetLeft, offsetTop, zoom, selectedElementIds } = api.getAppState()
    const elements = api.getSceneElements().map(el => ({
      id: el.id, type: el.type, x: el.x, y: el.y, width: el.width, height: el.height,
      group: el.groupIds[0], selected: !!selectedElementIds[el.id],
      text: el.type === "text" ? el.text : "",
      points: el.type === "line" ? el.points.map(([x, y]) => ({ x: el.x + x, y: el.y + y })) : [],
      meta: el.customData?.excalidrawExtensions as Metadata | undefined,
    }))
    return { id: api.id, elements, scrollX, scrollY, offsetLeft, offsetTop, zoom: zoom.value }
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

async function insert(page: Page) {
  const count = polygons(await scene(page)).length
  await button(page, "增强工具").click()
  await page.getByText("雷达图", { exact: true }).click()
  await expect.poll(async () => polygons(await scene(page)).length).toBe(count + 1)
  await expect(handles(page)).toHaveCount(6)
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
  const expected = view(s, selected(s).points[index])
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
    await expect(handle(page, index)).toHaveAccessibleName(`时效性 ${percent}`)
    expect(selected(await scene(page)).meta).toEqual(selected(s).meta)
    if (cancel === "Escape") await page.keyboard.press("Escape")
    else await handle(page, index).dispatchEvent("pointercancel", { pointerId: 1 })
  }
  await page.mouse.up()
}

async function checkVertex(page: Page, index: number, value: number) {
  await expect.poll(async () => {
    const s = await scene(page)
    const point = selected(s)?.points[index]
    if (!point) return null
    const target = axisPoint(s, index, value)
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

async function exportFile(page: Page) {
  const pending = page.waitForEvent("download")
  await button(page, "导出").click()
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

test("1. 插入六维图，拖动时效性，一次撤销和重做", async ({ page }) => {
  const initial = await insert(page)
  expect(selected(initial).meta!.config!.dims.map(d => d.value)).toEqual([90, 80, 65, 85, 70, 55])
  await checkVertex(page, 1, 80)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await page.keyboard.press("Control+Shift+z")
  await checkVertex(page, 1, 50)
  for (const cancel of ["Escape", "pointercancel"] as const) {
    await dragVertex(page, 1, 35, cancel)
    await checkVertex(page, 1, 50)
    await expect(handle(page, 1)).toHaveAccessibleName("时效性 50")
  }
  await page.mouse.click(310, 690)
  await expect(handles(page)).toHaveCount(0)
})

test("2. 原生平移、缩放、移动、等比缩放，零值、满值及 3 至 12 维", async ({ page }) => {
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
  await button(page, "编辑雷达图").click()
  await field(page, "维度数值 1").fill("75")
  await field(page, "维度数值 2").fill("45")
  await field(page, "维度名称 2").fill("中文维度名称")
  for (const i of [6, 5, 4]) await button(page, `删除维度 ${i}`).click()
  await button(page, "应用").click()
  await expect(handles(page)).toHaveCount(3)
  await checkVertex(page, 0, 75)
  await checkVertex(page, 1, 45)
  expect(member(await scene(page), "label", 1).text.replace(/\s/g, "")).toBe("中文维度名称")
  await button(page, "编辑雷达图").click()
  for (let i = 3; i < 12; i++) await button(page, "添加维度").click()
  await button(page, "应用").click()
  await expect(handles(page)).toHaveCount(12)
  await dragVertex(page, 11, 90)
  await checkVertex(page, 11, 90)

  await button(page, "编辑雷达图").click()
  await field(page, "维度名称 2").press("Control+a")
  await field(page, "维度名称 2").press("Backspace")
  await expect(button(page, "应用")).toBeDisabled()
  await button(page, "取消").click()
  await checkVertex(page, 1, 45)
  await button(page, "编辑雷达图").click()
  await button(page, "上移维度 2").click()
  await button(page, "颜色 #087f5b").click()
  await page.getByRole("combobox", { name: "填充" }).selectOption("solid")
  await page.getByRole("combobox", { name: "网格层数" }).selectOption("5")
  await field(page, "显示数值").uncheck()
  await button(page, "应用").click()
  await expect.poll(async () => selected(await scene(page))?.meta?.config).toMatchObject({
    levels: 5, fill: "solid", color: "#087f5b", showValues: false,
  })
  const styled = await scene(page)
  expect(member(styled, "label", 0).text).toBe("中文维度名称")
  expect(styled.elements.filter(el => el.meta?.role === "ring")).toHaveLength(5)
  expect(styled.elements.filter(el => el.meta?.role === "value")).toHaveLength(0)
})

test("3. 复制隔离、解组、独立移动文字、撤销恢复和保护条件", async ({ page, context }) => {
  const original = selected(await insert(page))
  await page.keyboard.press("Control+d")
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect(handle(page)).toBeVisible()
  const copy = selected(await scene(page))
  expect(copy.group).not.toBe(original.group)
  await moveGroup(page, -225, 100)
  await dragVertex(page, 1, 40)
  await checkVertex(page, 1, 40)
  const s = await scene(page)
  expect(polygons(s).find(e => e.id === original.id)?.meta).toEqual(original.meta)

  const label = member(s, "label", 0)
  const from = labelCenter(s, 0)
  await page.keyboard.press("Control+Shift+g")
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(290, 780)
  await drag(page, from, { x: from.x - 45, y: from.y - 35 })
  const moved = await scene(page)
  expect(moved.elements.find(el => el.id === label.id)?.x).toBeCloseTo(label.x - 45, 0)
  expect(polygons(moved).find(el => el.id === copy.id)?.x).toBe(selected(s).x)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.find(el => el.id === label.id)?.x).toBe(label.x)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => polygons(await scene(page)).find(el => el.id === copy.id)?.group).toBe(copy.group)
  await page.mouse.click(290, 780)
  await page.mouse.click(from.x, from.y)
  await expect(handle(page)).toBeVisible()
  await checkVertex(page, 1, 40)

  await button(page, "只读").click()
  await expect(handles(page)).toHaveCount(0)
  await expect(button(page, "增强工具")).toBeHidden()
  await button(page, "退出只读").click()
  await page.keyboard.press("Control+a")
  await expect(handles(page)).toHaveCount(0)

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
      await expect(button(fresh, "编辑雷达图")).toBeHidden()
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

test("4. 本地重开、刷新、跨页面文件导入、原版画布和无关图元", async ({ page, browser, baseURL }) => {
  const rectangle = await drawRectangle(page)
  await insert(page)
  await moveGroup(page, -230, 0)
  await insert(page)
  await moveGroup(page, 230, 0)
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
    const fresh = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } })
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
      await expect(button(fresh, "增强工具")).toHaveCount(0)
      await expect(handles(fresh)).toHaveCount(0)
    } else {
      await expect(handle(fresh)).toBeVisible()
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

test("5. 拖动中的组件被修改或删除时放弃提交", async ({ page }) => {
  const initial = await insert(page)
  const id = selected(initial).id
  await startVertexDrag(page, 1, 45)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 45")
  await remoteUpdate(page, [id], { annotate: true })
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 80")
  await page.mouse.up()
  await checkVertex(page, 1, 80)
  expect((await allRecords(page)).find(el => el.id === id)?.customData?.thirdParty).toEqual({ note: id })

  await startVertexDrag(page, 1, 60)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 60")
  await remoteUpdate(page, initial.elements.map(el => el.id), { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.up()
  expect((await scene(page)).elements).toHaveLength(0)
  const records = await allRecords(page)
  expect(records).toHaveLength(initial.elements.length)
  expect(records.every(el => el.isDeleted)).toBe(true)
})

test("6. 拖动期间保留外部更新、已删除记录、图层顺序及第三方数据", async ({ page }) => {
  const rectangle = await drawRectangle(page)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+d")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(2)
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(1)
  const s = await insert(page)
  const annotated = [selected(s).id, member(s, "value", 1).id]
  await remoteUpdate(page, annotated, { annotate: true })
  const before = await allRecords(page)
  const tombstone = before.find(el => el.isDeleted)
  expect(tombstone).toBeDefined()
  await startVertexDrag(page, 1, 50)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 50")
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

test("7. 组内编辑、锁定、旋转和成员缺失时隐藏控件并保留场景", async ({ page }) => {
  const s = await insert(page)
  const id = selected(s).id
  const enterGroup = (group: string | null) => page.evaluate(editingGroupId => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ appState: { editingGroupId }, captureUpdate: "NEVER" })
  }, group)
  await enterGroup(selected(s).group)
  await expect(handles(page)).toHaveCount(0)
  await button(page, "增强工具").click()
  await button(page, "雷达图").click()
  await expect(page.getByText("请先退出组内编辑，再插入图形")).toBeVisible()
  expect(polygons(await scene(page))).toHaveLength(1)
  await enterGroup(null)
  await expect(handles(page)).toHaveCount(6)
  for (const patch of [{ locked: true }, { angle: Math.PI / 6 }]) {
    await remoteUpdate(page, [id], patch)
    await expect(handles(page)).toHaveCount(0)
    await expect(button(page, "编辑雷达图")).toBeHidden()
    expect((await allRecords(page)).find(el => el.id === id)).toMatchObject(patch)
    await remoteUpdate(page, [id], { locked: false, angle: 0 })
    await expect(handles(page)).toHaveCount(6)
  }
  await remoteUpdate(page, [member(s, "axis", 2).id], { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  expect((await scene(page)).elements).toHaveLength(s.elements.length - 1)
  expect(polygons(await scene(page))).toEqual(polygons(s))
})

test("8. 紧凑窗口加载原生示例，六组名称与数值都在工具栏之间", async ({ page }) => {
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
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
})
