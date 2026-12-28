import { expect, test } from "vitest"
import { MathJaxTexFont } from "@mathjax/mathjax-tex-font/js/svg.js"
import { typeset } from "../src/formula/formula"
import { parseMath, sourceLimit } from "../src/formula/parse"

test("inline runs keep the surrounding words, escapes and multiple delimiters", () => {
  expect(parseMath("面积是 $\\pi r^2$，直径是 \\(2r\\)。")).toEqual([
    { kind: "text", value: "面积是 " }, { kind: "math", value: "\\pi r^2", display: false },
    { kind: "text", value: "，直径是 " }, { kind: "math", value: "2r", display: false },
    { kind: "text", value: "。" },
  ])
  const matrix = "\\begin{matrix}a & b \\\\ c & d\\end{matrix}"
  for (const [a, b] of [["$$", "$$"], ["\\[", "\\]"]]) {
    expect(parseMath(a + "\n" + matrix + "\n" + b)).toEqual([{ kind: "math", value: matrix, display: true }])
  }
  for (const literal of ["\\$40", "$20 和 $30", "$unfinished", "普通文字", "$x$" + "a".repeat(sourceLimit)]) {
    expect(parseMath(literal)).toBeNull()
  }
})

test("an entire inline equation including operators fits in a single SVG", () => {
  const equation = typeset("e^{i\\pi}+1=0", false)
  expect(equation.svg).toContain('data-c="3D"')
  expect(equation.svg).toContain('data-c="30"')
  expect(equation.width).toBeGreaterThan(3)
})

test("offline SVG contains glyph outlines, no shared cache or executable markup", () => {
  class CheckedFont extends MathJaxTexFont {
    static files = Object.keys(this.dynamicFiles)
  }
  expect(CheckedFont.files).toEqual([])
  expect(MathJaxTexFont.dynamicExtensions.size).toBe(0)
  for (const source of ["\\frac{a+b}{c}", "\\sum_{i=1}^n i", "x<y", "\\sqrt{x^2 + 1}",
    "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "p=\\text{准确率}"]) {
    const { width, height, svg } = typeset(source)
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain("<path")
    expect(svg).not.toMatch(/foreignObject|<script|<use|data-latex|href=|url\(|<style/i)
  }
})

test("bad input cannot load extra packages or poison the next formula", () => {
  const expected = typeset("x^2")
  for (const latex of ["\\badcommand", "\\frac{a}{", "\\require{html}", "\\href{url}{x}", "\\includegraphics{foo}"]) {
    expect(() => typeset(latex)).toThrow()
    expect(typeset("x^2")).toEqual(expected)
  }
})
