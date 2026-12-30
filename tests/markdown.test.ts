import { expect, test } from "vitest"
import { markdownTree } from "../src/markdown/markdownTree"
import { sourceLimit } from "../src/markdown/options"
import { renderMarkdown, type MarkdownOptions } from "../src/markdown/render"

const style: MarkdownOptions = { color: "#1e1e1e", fontSize: 20, hand: true, maxWidth: 0 }
const equations = (svg: string) => (svg.match(/<svg\b/g)?.length ?? 0) - 1

test("TeX delimiters retain their original offsets without rewriting code", () => {
  const source = "面积是 \\(\\pi r^2\\)，直径是 $2r$。 `\\(x\\)`\n\n\\[\n\\frac{a+b}{2}\n\\]\n\n~~~tex\n$literal$\n~~~"
  const { children } = markdownTree(source)
  const first = children[0]
  expect(first.type).toBe("paragraph")
  if (first.type !== "paragraph") throw new Error("missing paragraph")
  const runs = first.children.filter(n => n.type === "inlineMath")
  expect(runs.map(n => n.value)).toEqual(["\\pi r^2", "2r"])
  expect(runs.map(n => source.slice(n.position?.start.offset, n.position?.end.offset))).toEqual(["\\(\\pi r^2\\)", "$2r$"])
  expect(first.children.at(-1)).toMatchObject({ type: "inlineCode", value: "\\(x\\)" })
  expect(children[1]).toMatchObject({ type: "math", value: "\\frac{a+b}{2}" })
  expect(children[2]).toMatchObject({ type: "code", value: "$literal$" })
})

test("handwritten glyphs are portable, deterministic and reuse local outlines", async () => {
  const source = "面积面积 AaAa"
  const result = await renderMarkdown(source, style)
  expect(await renderMarkdown(source, style)).toEqual(result)
  const { svg } = result
  expect(svg).not.toMatch(/<text|<foreignObject|<style|<image/)
  const ids = [...svg.matchAll(/<path id="([^"]+)"/g)].map(m => m[1])
  const refs = [...svg.matchAll(/<use href="#([^"]+)"/g)].map(m => m[1])
  expect(new Set(ids)).toEqual(new Set(refs))
  expect(ids).toHaveLength(4)
  expect(refs).toHaveLength(8)
  expect((await renderMarkdown(source, { ...style, hand: false })).svg).toEqual(svg)
})

test("layout fits multiline notes and wraps code, lists and GFM tables to the requested span", async () => {
  const plain = await renderMarkdown("测试", style)
  const heading = await renderMarkdown("# 测试", style)
  expect(heading.height).toBeGreaterThan(plain.height)
  expect(heading.width).toBeGreaterThan(plain.width)
  const source = [
    "> **标题** 与 *斜体*、~~删除~~。", "", "1. 任务清单", "   - [x] 完成第一项", "   - [ ] 下一步",
    "", "---", "", "| 名称 | 结果 |", "| --- | ---: |", "| 积分 | $\\int_0^1 x^2 dx$ |",
    "", "~~~js", "console.log('this code line wraps in narrow boxes')", "~~~",
  ].join("\n")
  const full = await renderMarkdown(source, style)
  const narrow = await renderMarkdown(source, { ...style, maxWidth: 215 })
  expect(narrow.width).toBeLessThanOrEqual(215)
  expect(narrow.height).toBeGreaterThan(full.height)
  expect(equations(narrow.svg)).toBe(1)
  expect(narrow.diagnostics).toEqual([])
  expect(narrow.svg).not.toMatch(/NaN|Infinity/)
})

test("invalid TeX stays visible, reports the original line and does not affect other equations", async () => {
  const source = "价格 $20 和 $30\n\n$x$ 与 \\(\\unknowncommand{x}\\)\n\n$$\\frac12$$"
  const result = await renderMarkdown(source, style)
  expect(result.diagnostics).toEqual([{ line: 3, message: expect.any(String) }])
  expect(result.svg).toContain("#c92a2a")
  expect(equations(result.svg)).toBe(2)
})

test("a multiline display formula keeps both ends and the line of prose after it", async () => {
  const expected = await renderMarkdown("$$x+y =z$$\n下一行", style)
  for (const source of ["$$x+y\n=z$$\n下一行", "\\[x+y\n=z\\]\n下一行"]) {
    expect(await renderMarkdown(source, style)).toEqual(expected)
  }
  const broken = await renderMarkdown("标题\n\n$$\nx+y\n=z", style)
  expect(broken.diagnostics).toEqual([{ line: 3, message: expect.stringContaining("$$") }])
  expect(equations(broken.svg)).toBe(0)
})

test("pasted HTML, external links, image URLs and TeX cannot add active SVG content", async () => {
  const source = [
    "<script>alert(1)</script>", "", "[label](https://example.invalid/path) ![alt](https://example.invalid/image)",
    "", '<img src="https://example.invalid/" onerror="alert(1)">', "", "$\\href{https://example.invalid/}{x}$",
  ].join("\n")
  const { svg } = await renderMarkdown(source, style)
  expect(svg).not.toMatch(/example\.invalid|<script|<foreignObject|<image|<a\b|onerror|href="(?!#)|url\(/i)
  expect(svg).toContain("<path")
})

test("hostile options and excessive input are rejected before producing an image", async () => {
  for (const patch of [{ fontSize: NaN }, { maxWidth: -1 }, { color: 'red" onload="x' }]) {
    await expect(renderMarkdown("Hello", { ...style, ...patch })).rejects.toThrow(RangeError)
  }
  await expect(renderMarkdown("a".repeat(sourceLimit + 1), style)).rejects.toThrow(RangeError)
  await expect(renderMarkdown(">".repeat(40) + "nested", style)).rejects.toThrow(RangeError)
})
