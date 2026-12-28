import { locales } from "../src/i18n"
import { expect, test } from "vitest"
import { MathJaxTexFont } from "@mathjax/mathjax-tex-font/js/svg.js"
import { typeset } from "../src/formula/formula"
import { diagnose, parseMath, sourceLimit } from "../src/formula/parse"
import { parseInline } from "../src/formula/inline"
import { symbols, helpTopics } from "../src/help/commands"

test("inline runs keep the surrounding words, escapes and multiple delimiters", () => {
  expect(parseMath("面积是 $\\pi r^2$，直径是 \\(2r\\)。")).toEqual([
    { kind: "text", value: "面积是 " }, { kind: "math", value: "\\pi r^2", display: false, source: "$\\pi r^2$" },
    { kind: "text", value: "，直径是 " }, { kind: "math", value: "2r", display: false, source: "\\(2r\\)" },
    { kind: "text", value: "。" },
  ])
  const matrix = "\\begin{matrix}a & b \\\\ c & d\\end{matrix}"
  for (const [a, b] of [["$$", "$$"], ["\\[", "\\]"]]) {
    const source = a + "\n" + matrix + "\n" + b
    expect(parseMath(source)).toEqual([{ kind: "math", value: matrix, display: true, source }])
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

test("every help example and named symbol parses with the bundled TeX configuration", () => {
  expect(new Set(symbols).size).toBe(483)
  for (const source of [...Object.values(locales).flatMap(m => helpTopics(m).flatMap(t => t.entries.map(row => row[1]))), ...symbols.map(s => "$\\" + s + "$")]) {
    const runs = parseInline(source)
    expect(runs?.some(r => r.kind === "math" || r.style), source).toBe(true)
    for (const run of runs ?? []) {
      expect(run.kind).not.toBe("error")
      if (run.kind === "math") expect(() => typeset(run.value), source).not.toThrow()
    }
  }
})

test("text commands preserve nested styles, surrounding words and intact math", () => {
  const source = "先\\emph{外\\emph{内}层}再\\textcolor{#1971c2}{\\textbf{看}$x_{i}$}。"
  const runs = parseInline(source)!
  expect(runs.map(r => r.value)).toEqual(["先", "外", "内", "层", "再", "看", "x_{i}", "。"])
  expect(runs.map(r => r.style?.fontStyle).slice(1, 4)).toEqual(["italic", "normal", "italic"])
  expect(runs[5].style).toEqual({ color: "#1971c2", fontWeight: "bold" })
  expect(runs[6]).toMatchObject({ kind: "math", style: { color: "#1971c2" } })
  expect(runs[7].style).toBeUndefined()
  expect(parseInline(source, true)).toEqual(parseMath(source))
  for (const input of ["\\emph{未完成", "\\\\textbf{字面}", "\\emphasis{unknown}",
    "\\textcolor{url(x)}{text}", "\\textcolor{red;display:none}{text}", "\\emph{".repeat(15) + "a" + "}".repeat(15)]) {
    expect(parseInline(input), input).toBeNull()
  }
})

test("emphasis is accepted in math and nested text arguments", () => {
  for (const input of ["\\emph{Important}", "\\text{a \\emph{word}}", "\\text{\\textbf{重点}}"]) {
    expect(typeset(input).svg).toContain("<svg")
  }
})

test("local color settings cannot leak across formulas or reference other resources", () => {
  expect(typeset("\\textcolor{#6741d9}{x}").svg).toContain("#6741d9")
  const original = typeset("\\color{red}x")
  typeset("\\definecolor{red}{RGB}{1,2,3}\\color{red}y")
  expect(typeset("\\color{red}x")).toEqual(original)
  expect(() => typeset("\\textcolor{url(https://example.invalid)}{x}")).toThrow()
})

test("diagnostics locate a nested command, a missing brace and an unclosed delimiter in the original input", () => {
  for (const [source, token] of [["$  x+\\frac{\\oops}{2} $", "\\oops"], ["$$\\frac{2}{$$", "{"],
    ["\\(\\bad\\)", "\\bad"], ["$x^", "$"], ["$a^$", "^"], ["$x}+1$", "}"]]) {
    const run = parseMath(source)![0]
    if (run.kind === "text") throw new Error("missing diagnostic")
    let error: unknown
    if (run.kind === "math") {
      try { typeset(run.value, false) } catch (err) { error = err }
      expect(error).toBeTruthy()
    }
    const issue = diagnose(run, error)
    expect(issue.source.slice(issue.start, issue.end), source).toBe(token)
  }
})
