import { symbols } from "../help/commands"
import { inMath, sourceLimit } from "../formula/parse"

export type Command = {
  name: string
  label: string
  preview: string
  args: number
  text: boolean
}

const styles: Command[] = [
  ["textbf", "加粗", "重点"], ["emph", "强调", "Focus"], ["textcolor", "颜色", "蓝色"],
  ["underline", "下划线", "重点"], ["textit", "斜体", "Text"], ["texttt", "等宽", "Code"],
  ["sout", "删除线", "旧版"],
].map(([name, label, sample]) => ({
  name, label, preview: "\\" + name + (name === "textcolor" ? "{#1971c2}" : "") + "{" + sample + "}",
  args: name === "textcolor" ? 2 : 1, text: true,
}))

// Examples are only used for previews. Insertion leaves the arguments empty.
const templates = [
  ["frac", "分数", "{a}{b}"], ["sqrt", "平方根", "{x}"], ["sum", "求和"], ["int", "积分"],
  ["alpha", "阿尔法"], ["pi", "圆周率"], ["infty", "无穷"], ["beta", "贝塔"],
  ["gamma", "伽马"], ["Gamma", "大写伽马"], ["delta", "德尔塔"], ["Delta", "大写德尔塔"],
  ["theta", "西塔"], ["lambda", "拉姆达"], ["sigma", "西格玛"], ["omega", "欧米伽"],
  ["dfrac", "大分数", "{a}{b}"], ["tfrac", "小分数", "{a}{b}"], ["binom", "二项式", "{n}{k}"],
  ["text", "公式内文字", "{abc}"], ["mathbf", "粗体", "{v}"], ["mathbb", "双线体", "{R}"],
  ["mathcal", "花体", "{F}"], ["mathrm", "正体", "{x}"], ["mathit", "斜体", "{x}"],
  ["mathfrak", "哥特体", "{A}"], ["vec", "向量", "{v}"], ["hat", "帽号", "{x}"],
  ["bar", "上划线", "{x}"], ["overline", "上划线", "{AB}"], ["overrightarrow", "向量", "{AB}"],
  ["dot", "点号", "{x}"], ["ddot", "双点号", "{x}"], ["tilde", "波浪号", "{x}"],
  ["boxed", "方框", "{x}"], ["operatorname", "算子", "{rank}"],
  ["sin", "正弦"], ["cos", "余弦"], ["tan", "正切"], ["log", "对数"], ["ln", "自然对数"],
  ["lim", "极限"], ["exp", "指数"], ["max", "最大值"], ["min", "最小值"],
  ["prod", "连乘"], ["partial", "偏导"], ["nabla", "梯度"], ["times", "乘号"], ["pm", "正负号"],
  ["rightarrow", "右箭头"], ["leftarrow", "左箭头"], ["Rightarrow", "推出"], ["approx", "近似"],
]
const math: Command[] = []
const known = new Set<string>()
for (const [name, label = "符号", example = ""] of [...templates, ...symbols.map(name => [name])]) {
  if (known.has(name)) continue
  known.add(name)
  math.push({ name, label, preview: "$\\" + name + example + "$",
    args: example.split("{").length - 1, text: false })
}
const bodyCommands = [...styles, ...math]
export const mathCommands = [...math, ...styles.filter(c => c.name !== "sout")]

export function suggestions(value: string, caret: number, multilineLabels = false) {
  if (value.length > sourceLimit) return null
  const prefix = value.slice(0, caret)
  const match = /\\([A-Za-z]{0,36})$/.exec(prefix)
  if (!match) return null
  const start = match.index
  const before = prefix.slice(0, start)
  if ((before.match(/\\+$/)?.[0].length ?? 0) % 2 || /[A-Za-z]:$/.test(before)) return null
  const inside = inMath(multilineLabels ? before.slice(before.lastIndexOf("\n") + 1) : before)
  const typed = match[1]
  const lower = typed.toLowerCase()
  const commands = inside ? mathCommands : bodyCommands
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
