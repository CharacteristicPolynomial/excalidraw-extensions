export type Run = { kind: "text" | "math"; value: string; display?: boolean }
export const sourceLimit = 4096

// One pass over the native source. Keep both escaped dollar signs and
// unmatched delimiters literal, including normal writing about prices.
export function parseMath(text: string): Run[] | null {
  if (!text || text.length > sourceLimit || !/[$]|\\[[(]/.test(text)) return null
  const runs: Run[] = []
  const token = /\\(?:[()[\]$\\])|\$\$?/g
  let from = 0
  let open: { at: number; end: number; close: string; display: boolean } | null = null
  for (const match of text.matchAll(token)) {
    const mark = match[0], i = match.index!
    if (open && mark === open.close) {
      const raw = text.slice(open.end, i)
      if (mark === "$" && (/\n/.test(raw) || (/\s$/.test(raw) && /\d/.test(text[i + 1] ?? "")))) {
        open = { at: i, end: i + 1, close: "$", display: false }
        continue
      }
      if (raw.trim()) {
        if (open.at > from) runs.push({ kind: "text", value: text.slice(from, open.at) })
        runs.push({ kind: "math", value: raw.trim(), display: open.display })
        from = i + mark.length
      }
      open = null
    } else if (!open) {
      const close: string = mark === "\\(" ? "\\)" : mark === "\\[" ? "\\]" :
        mark === "$" || mark === "$$" ? mark : ""
      if (close) open = { at: i, end: i + mark.length, close, display: mark === "$$" || mark === "\\[" }
    }
  }
  if (!runs.length) return null
  if (from < text.length) runs.push({ kind: "text", value: text.slice(from) })
  return runs
}
