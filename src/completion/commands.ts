import type { Messages } from "../i18n/locales/en"
import { symbols } from "../help/commands"
import { inMath, sourceLimit } from "../formula/parse"

export type Command = {
  name: string
  label: keyof Messages
  preview: string
  args: number
  text: boolean
}

const styles: Command[] = ([
  ["textbf", "bold"], ["emph", "emphasis"], ["textcolor", "color"],
  ["underline", "underline"], ["textit", "italic"], ["texttt", "mono"],
] as const).map(([name, label]) => ({
  name, label, preview: "$\\" + name + (name === "textcolor" ? "{#1971c2}" : "") + "{Aa}$",
  args: name === "textcolor" ? 2 : 1, text: true,
}))

// Examples are only used for previews. Insertion leaves the arguments empty.
const templates: [string, keyof Messages, string?][] = [
  ["frac", "fraction", "{a}{b}"], ["sqrt", "squareRoot", "{x}"], ["sum", "sum"], ["int", "integral"],
  ["alpha", "alpha"], ["pi", "pi"], ["infty", "infinity"], ["beta", "beta"],
  ["gamma", "gamma"], ["Gamma", "bigGamma"], ["delta", "delta"], ["Delta", "bigDelta"],
  ["theta", "theta"], ["lambda", "lambda"], ["sigma", "sigma"], ["omega", "omega"],
  ["dfrac", "largeFrac", "{a}{b}"], ["tfrac", "smallFrac", "{a}{b}"], ["binom", "binom", "{n}{k}"],
  ["text", "inMath", "{abc}"], ["mathbf", "mathBold", "{v}"], ["mathbb", "blackboard", "{R}"],
  ["mathcal", "calligraphic", "{F}"], ["mathrm", "roman", "{x}"], ["mathit", "italic", "{x}"],
  ["mathfrak", "fraktur", "{A}"], ["vec", "vector", "{v}"], ["hat", "hat", "{x}"],
  ["bar", "bar", "{x}"], ["overline", "bar", "{AB}"], ["overrightarrow", "vector", "{AB}"],
  ["dot", "dot", "{x}"], ["ddot", "ddot", "{x}"], ["tilde", "tilde", "{x}"],
  ["boxed", "box", "{x}"], ["operatorname", "operator", "{rank}"],
  ["sin", "sin"], ["cos", "cos"], ["tan", "tan"], ["log", "log"], ["ln", "ln"],
  ["lim", "limit"], ["exp", "exp"], ["max", "max"], ["min", "min"],
  ["prod", "product"], ["partial", "partial"], ["nabla", "gradient"], ["times", "times"], ["pm", "pm"],
  ["rightarrow", "right"], ["leftarrow", "left"], ["Rightarrow", "implies"], ["approx", "approx"],
]
const math: Command[] = []
const known = new Set<string>()
for (const [name, label = "symbol", example = ""] of [...templates, ...symbols.map(name => [name] as const)]) {
  if (known.has(name)) continue
  known.add(name)
  math.push({ name, label, preview: "$\\" + name + example + "$",
    args: example.split("{").length - 1, text: false })
}
export const mathCommands = [...math, ...styles]

// Ignore unfinished code spans and fences while the user is typing.
function inCode(prefix: string) {
  let fence = "", ticks = ""
  for (const line of prefix.split("\n")) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = ""
    } else if (marker) {
      fence = marker
      ticks = ""
    } else if (!line.trim()) {
      ticks = ""
    } else {
      for (const [run] of line.matchAll(/\\.|`+/g)) {
        if (run[0] === "`") ticks = run === ticks ? "" : ticks || run
      }
    }
  }
  return !!(fence || ticks)
}

export function suggestions(value: string, caret: number) {
  if (value.length > sourceLimit) return null
  const prefix = value.slice(0, caret)
  const match = /\\([A-Za-z]{0,36})$/.exec(prefix)
  if (!match) return null
  const start = match.index
  const before = prefix.slice(0, start)
  if ((before.match(/\\+$/)?.[0].length ?? 0) % 2 || /[A-Za-z]:$/.test(before)) return null
  if (/[`~]/.test(before) && inCode(before)) return null
  const inside = inMath(before)
  const typed = match[1]
  const lower = typed.toLowerCase()
  const commands = inside ? mathCommands : math
  const matches = commands.filter(c => c.name.toLowerCase().startsWith(lower))
  const rank = (c: Command) => c.name === typed ? 0 : c.name.startsWith(typed) ? 1 : 2
  const items = matches.sort((a, b) => rank(a) - rank(b)).slice(0, 6)
  return items.length ? { items, start, caret, typed, inside, value } : null
}

export type Query = NonNullable<ReturnType<typeof suggestions>>

export function insertion(query: Query, command: Command) {
  const { value, start, caret, inside } = query
  // Editing in the middle of an existing command should not duplicate its
  // tail. Preserve unrelated text following a newly inserted backslash.
  const suffix = value.slice(caret).match(/^[A-Za-z]+/)?.[0] ?? ""
  const end = command.name === query.typed + suffix ? caret + suffix.length : caret
  const existing = value[end] === "{"
  const wrap = !inside && !command.text && !existing
  const head = (wrap ? "$" : "") + "\\" + command.name
  const body = head + (existing ? "" : "{}".repeat(command.args))
  const text = body + (wrap ? "$" : "")
  const stops: number[] = []
  for (let i = 0; !existing && i < command.args; ++i) stops.push(start + head.length + i * 2 + 1)
  // Exit the last argument just past its brace. Plain symbols have no tab stops.
  stops.push(start + (stops.length ? body.length : text.length))
  return { start, end, text, stops }
}
