import type { Messages } from "../i18n/locales/en"

import { sourceLimit } from "../markdown/options"
export { sourceLimit }

type Diagnostic = { key: keyof Messages; value?: string }

export type Run = { kind: "text"; value: string }
  | { kind: "math"; value: string; source: string; display: boolean }
  | { kind: "error"; value: string; message: Diagnostic }

// One pass over the native source. Keep both escaped dollar signs and
// unmatched delimiters literal, including normal writing about prices.
function scan(text: string) {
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
        runs.push({ kind: "math", value: raw.trim(), display: open.display, source: text.slice(open.at, i + mark.length) })
        from = i + mark.length
      }
      open = null
    } else if (!open) {
      const close: string = mark === "\\(" ? "\\)" : mark === "\\[" ? "\\]" :
        mark === "$" || mark === "$$" ? mark : ""
      if (close) open = { at: i, end: i + mark.length, close, display: mark === "$$" || mark === "\\[" }
    }
  }
  return { runs, open, from }
}

export function inMath(prefix: string) {
  const { open } = scan(prefix)
  return !!open && (open.display || !prefix.slice(open.end).includes("\n"))
}

export function parseMath(text: string): Run[] | null {
  if (!text || text.length > sourceLimit || !/[$]|\\[[(]/.test(text)) return null
  const parsed = scan(text)
  const { runs, open } = parsed
  let from = parsed.from
  // An isolated price or a literal dollar is ordinary text. Only diagnose
  // an unclosed single $ when the content looks like a formula.
  if (open && (open.close !== "$" || /^[a-zA-Z\\π][^\n]*[\\^_=+{}]/.test(text.slice(open.end)))) {
    if (open.at > from) runs.push({ kind: "text", value: text.slice(from, open.at) })
    runs.push({ kind: "error", value: text.slice(open.at), message: { key: "missingEnd", value: open.close } })
    return runs
  }
  if (!runs.length) return null
  if (from < text.length) runs.push({ kind: "text", value: text.slice(from) })
  return runs
}

export type Problem = { source: string; start: number; end: number; message: Diagnostic }

export function diagnose(run: Exclude<Run, { kind: "text" }>, error?: unknown): Problem {
  if (run.kind === "error") {
    return { source: run.value, start: 0, end: run.value.startsWith("$") && !run.value.startsWith("$$") ? 1 : 2,
      message: run.message }
  }
  const { source, value } = run
  const { id, input, end: cursor, message } = (error ?? {}) as {
    id?: string; input?: string; end?: number; message?: string
  }
  const offset = source.indexOf(value, source.startsWith("$") && !source.startsWith("$$") ? 1 : 2)
  const prefix = input === value ? 0 : input === "\\textstyle " + value ? "\\textstyle ".length : -1
  const stop = prefix >= 0 && cursor !== undefined ? cursor - prefix : undefined
  let start = 0, end = value.length
  const token = id === "UnknownEnv" ? message?.match(/'([\w*]+)'/)?.[1] : message?.match(/\\[a-zA-Z]+/)?.[0]
  if (token && value.includes(token)) {
    const pos = value.lastIndexOf(token, stop == null ? value.length : stop - token.length)
    start = pos < 0 ? value.indexOf(token) : pos
    end = start + token.length
  } else if (stop && stop <= value.length) {
    end = stop
    start = end - 1
    if (/[\uDC00-\uDFFF]/.test(value[start])) start--
  } else if (id === "DoubleExponent" || id === "DoubleSubscripts") {
    start = Math.max(0, value.lastIndexOf(id === "DoubleExponent" ? "^" : "_"))
    end = start + 1
  }
  return { source, message: formulaError(error), start: offset + start, end: offset + end }
}

export function formulaError(error: unknown): Diagnostic {
  const { id, message } = (error ?? {}) as { id?: string; message?: string }
  const command = message?.match(/\\[a-zA-Z]{1,48}/)?.[0]
  switch (id) {
    case "UndefinedControlSequence": return { key: "unknownCommand", value: command }
    case "UnknownEnv": return { key: "unknownEnv", value: message?.match(/'([\w*]+)'/)?.[1] }
    case "MissingCloseBrace":
    case "ExtraOpenMissingClose": return { key: "missingBrace" }
    case "ExtraCloseMissingOpen": return { key: "extraBrace" }
    case "MissingArgFor": return { key: "missingArg", value: command }
    case "MissingScript": return { key: "missingScript" }
    case "DoubleExponent": return { key: "doubleSuper" }
    case "DoubleSubscripts": return { key: "doubleSub" }
    case "ExtraLeftMissingRight": return { key: "pairRight" }
    case "ExtraRightMissingLeft": return { key: "pairLeft" }
    default: return { key: "invalid" }
  }
}
