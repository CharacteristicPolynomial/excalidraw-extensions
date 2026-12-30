import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import type { Root, RootContent } from "mdast"

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath).freeze()

// Paste-friendly TeX delimiters. Preserve offsets for diagnostics and leave
// code, literal HTML and existing math runs untouched. The spaces around
// inline math get trimmed by the Markdown parser.
function normalize(source: string, tree: Root) {
  const protectedRanges: [number, number][] = []
  const chars = source.split("")
  function inline(start: number, end: number) {
    chars[start] = chars[end + 1] = "$"
    chars[start + 1] = chars[end] = " "
  }
  function visit(node: Root | RootContent) {
    if ("children" in node) node.children.forEach(visit)
    else if (node.type !== "text" && node.position) {
      const start = node.position.start.offset!, end = node.position.end.offset!
      protectedRanges.push([start, end])
      // A multiline $$x … y$$ is parsed as an unclosed fence, treating
      // x as metadata and swallowing the paragraph after y. Preserve both.
      if (node.type === "math" && (node.meta || node.value.includes("$$"))) {
        const raw = source.slice(start, end)
        const close = raw.indexOf("$$", 2)
        if (close > 2 && !raw.slice(2, close).includes("$")) inline(start, start + close)
      }
    }
  }
  visit(tree)
  const tokens = /\\[\\()[\]]/g
  let index = 0
  let open: { at: number; display: boolean } | undefined
  for (const match of source.matchAll(tokens)) {
    const at = match.index!
    while (protectedRanges[index]?.[1] <= at) index++
    if (protectedRanges[index]?.[0] <= at) {
      open = undefined
      continue
    }
    const mark = match[0][1]
    if (mark === "[" || mark === "(") {
      open = { at, display: mark === "[" }
    } else if (open && mark === (open.display ? "]" : ")")) {
      const value = source.slice(open.at + 2, at)
      if (value.trim() && !value.includes("$")) {
        if (open.display && /^[ \t]*\r?\n/.test(value) && /\n[ \t]*$/.test(value)) {
          chars[open.at] = chars[open.at + 1] = chars[at] = chars[at + 1] = "$"
        } else inline(open.at, at)
      }
      open = undefined
    }
  }
  return chars.join("")
}

export function markdownTree(source: string) {
  const original = parser.parse(source)
  function check(node: Root | RootContent, depth: number) {
    if (depth > 32) throw new RangeError("Markdown nesting is too deep")
    if ("children" in node) node.children.forEach(child => check(child, depth + 1))
  }
  check(original, 0)
  if (!/\\[[(]|\$\$/.test(source)) return original
  const normalized = normalize(source, original)
  if (normalized === source) return original
  const tree = parser.parse(normalized)
  check(tree, 0)
  return tree
}
