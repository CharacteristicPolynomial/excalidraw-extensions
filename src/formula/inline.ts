import type { CSSProperties } from "react"
import { parseMath, sourceLimit, type Run } from "./parse"

type StyledRun = Run & { style?: CSSProperties }

// Read only the text between math runs. Braces inside TeX belong to MathJax.
// Use a small fixed vocabulary so drawing text never becomes arbitrary CSS.
const token = /\\[\\{}]|\\(?:(emph|textbf|textit|texttt|underline|sout)|textcolor\{(#[\da-fA-F]{3}(?:[\da-fA-F]{3})?|[A-Za-z]{1,24})\})\{|[{}]/g

function extend(base: CSSProperties, name: string, color?: string): CSSProperties {
  const style = { ...base }
  switch (name) {
    case "emph": style.fontStyle = base.fontStyle === "italic" ? "normal" : "italic"; break
    case "textit": style.fontStyle = "italic"; break
    case "textbf": style.fontWeight = "bold"; break
    case "texttt": style.fontFamily = "ui-monospace, Consolas, monospace"; break
    case "sout":
    case "underline": {
      const lines = new Set(base.textDecorationLine?.split(" ") ?? [])
      lines.add(name === "sout" ? "line-through" : "underline")
      style.textDecorationLine = [...lines].join(" ")
      style.textUnderlineOffset = "0.08em"
      break
    }
    default: style.color = color
  }
  return style
}

export function parseInline(text: string, editing = false): StyledRun[] | null {
  if (!text || text.length > sourceLimit) return null
  const math = parseMath(text)
  if (editing || !text.includes("\\") || !text.includes("{")) return math
  const result: StyledRun[] = []
  const stack: { style: CSSProperties; depth: number }[] = []
  let count = 0
  function add(run: Run) {
    const current = stack.at(-1)
    result.push(current ? { ...run, style: current.style } : run)
  }
  for (const run of math ?? [{ kind: "text" as const, value: text }]) {
    if (run.kind !== "text") {
      add(run)
      continue
    }
    let from = 0
    for (const match of run.value.matchAll(token)) {
      const [mark, name, color] = match
      const current = stack.at(-1)
      if (mark === "{" && current) current.depth++
      if (mark === "}" && current && current.depth) {
        current.depth--
        continue
      }
      if (!name && !color && !(mark === "}" && current)) continue
      if (match.index > from) add({ kind: "text", value: run.value.slice(from, match.index) })
      from = match.index + mark.length
      if (mark === "}") stack.pop()
      else {
        if (++count > 64 || stack.length >= 12) return math
        stack.push({ style: extend(current?.style ?? {}, name, color), depth: 0 })
      }
    }
    if (from < run.value.length) add({ kind: "text", value: run.value.slice(from) })
  }
  // Leave incomplete commands and ordinary paths literal.
  return stack.length || !count ? math : result
}
