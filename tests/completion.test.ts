import { expect, test } from "vitest"
import { insertion, mathCommands, suggestions } from "../src/completion/commands"
import { symbols } from "../src/help/commands"
import { typeset } from "../src/formula/formula"

const query = (source: string) => suggestions(source, source.length)!

test("completions respect the current TeX delimiter, case and escapes", () => {
  expect(query("\\").items[0].name).toBe("frac")
  for (const prefix of ["$x+", "$$a\n", "\\(x", "\\[a\n", "price \\$40 and $"]) {
    expect(query(prefix + "\\").items[0].name, prefix).toBe("frac")
  }
  expect(query("$x$ \\emph")).toBeNull()
  expect(query("$\\emph").items[0].name).toBe("emph")
  expect(query("$\\ga").items[0].name).toBe("gamma")
  expect(query("$\\Ga").items[0].name).toBe("Gamma")
  expect(query("$\\sout")).toBeNull()
  expect(query("\\sout")).toBeNull()
  expect(query("$x\n\\fr")?.inside).toBe(false)
  for (const code of ["`", "``", "```js\n", "~~~tex\n"]) expect(query(code + "\\fr")).toBeNull()
  expect(query("~~~tex\n\\literal\n~~~\n\\fr").items[0].name).toBe("frac")
  for (const s of ["普通文字", "C:\\te", "\\\\", "$a\\\\b", "\\unknownname", "\\alpha ", "\\emph{", "/fr", "x".repeat(8192) + "\\"]) {
    expect(query(s), s).toBeNull()
  }
})

test("argument stops, existing braces and trailing words survive expansion", () => {
  function expand(before: string, after = "") {
    const q = suggestions(before + after, before.length)!
    return insertion(q, q.items[0])
  }
  expect(expand("$\\fr")).toEqual({ start: 1, end: 4, text: "\\frac{}{}", stops: [7, 9, 10] })
  expect(expand("\\fr")).toEqual({ start: 0, end: 3, text: "$\\frac{}{}$", stops: [7, 9, 10] })
  expect(expand("\\sqrt").stops).toEqual([7, 8])
  expect(expand("\\alpha").stops).toEqual([8])
  expect(expand("$\\emph").stops).toEqual([7, 8])
  expect(expand("$\\textcolor").stops).toEqual([12, 14, 15])
  expect(expand("$\\textc").text).toBe("\\textcolor{}{}")
  expect(expand("\\te", "hello").end).toBe(3)
  expect(expand("$\\al", "pha$").end).toBe(7)
  expect(expand("$\\fr", "{x}{y}$").text).toBe("\\frac")
})

test("every symbol can be reached by its exact name and all suggested math previews typeset", () => {
  for (const name of symbols) {
    const { items } = query("$\\" + name)
    expect(items[0].name).toBe(name)
    expect(items.length).toBeLessThanOrEqual(6)
  }
  for (const { name, preview } of mathCommands) {
    expect(() => typeset(preview.slice(1, -1)), name).not.toThrow()
  }
})
