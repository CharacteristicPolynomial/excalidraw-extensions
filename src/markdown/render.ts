import type { PhrasingContent, RootContent, Table } from "mdast"
import { en, type Messages } from "../i18n/locales/en"
import { formulaError } from "../formula/parse"
import { equationSvg } from "../formula/formula"
import { createGlyphs } from "./fonts"
import { markdownTree } from "./markdownTree"
import { sourceLimit, validOptions, type MarkdownOptions } from "./options"

export type { MarkdownOptions } from "./options"

type Diagnostic = { line: number; message: string }
type Style = { size: number; color: string; bold?: boolean; italic?: boolean; strike?: boolean; link?: boolean }
type Box = {
  width: number
  height: number
  baseline: number
  paint: (x: number, y: number, width: number) => string
}
type Part = Omit<Box, "paint"> & {
  paint: (x: number, baseline: number) => string
  gap?: boolean
  display?: boolean
}

const round = (n: number) => Math.round(n * 100) / 100
const background = (x: number, y: number, w: number, h: number, r: number) =>
  `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${round(r)}" fill="currentColor" fill-opacity=".07"/>`

// Use content width rather than a fixed paper size. Only after layout do
// display equations, dividers and code backgrounds know the available span.
function stack(boxes: Box[], gap: number): Box {
  const width = Math.max(0, ...boxes.map(b => b.width))
  const height = boxes.reduce((h, b, i) => h + b.height + (i ? gap : 0), 0)
  return { width, height, baseline: boxes[0]?.baseline ?? 0, paint(x, y, span) {
    return boxes.map(b => {
      const svg = b.paint(x, y, span)
      y += b.height + gap
      return svg
    }).join("")
  } }
}

function line(parts: Part[], size: number): Box {
  if (parts.length === 1 && parts[0].display) return centered(parts[0])
  const baseline = Math.max(size * .91, ...parts.map(p => p.baseline))
  const depth = Math.max(size * .23, ...parts.map(p => p.height - p.baseline))
  const width = parts.reduce((w, part) => w + part.width, 0)
  return { width, height: baseline + depth, baseline, paint(x, y) {
    return parts.map(p => {
      const svg = p.paint(x, y + baseline)
      x += p.width
      return svg
    }).join("")
  } }
}

function centered(part: Part): Box {
  return { ...part, paint(x, y, span) {
    return part.paint(x + (span - part.width) / 2, y + part.baseline)
  } }
}

function wrap(parts: (Part | null)[], size: number, limit: number) {
  const rows: Box[] = []
  let current: Part[] = []
  let used = 0
  function flush() {
    while (current.at(-1)?.gap) current.pop()
    rows.push(line(current, size))
    current = []
    used = 0
  }
  for (const part of parts) {
    if (!part) { flush(); continue }
    if (!part.gap && used && used + part.width > limit) flush()
    if (part.gap && !used) continue
    current.push(part)
    used += part.width
  }
  if (current.length || !rows.length) flush()
  return stack(rows, size * .29)
}

// Keep punctuation with the preceding character and avoid breaking emoji.
const words = /\n|[^\S\n]+|[（「《【“‘]?(?:[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\p{M}*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+)[，。、：；？！…）”’》」】,.!?;:]*/gu

export async function renderMarkdown(source: string, options: MarkdownOptions, m: Messages = en) {
  if (typeof source !== "string" || source.length > sourceLimit || !validOptions(options)) {
    throw new RangeError("Invalid Markdown options or content length")
  }

  const { fontSize: em, color, maxWidth } = options
  const tree = markdownTree(source)
  const glyphs = await createGlyphs()
  const face = "hand"
  const diagnostics: Diagnostic[] = []
  const formulas = new Map<string, ReturnType<typeof equationSvg> | null>()
  const baseStyle: Style = { color, size: em }
  const padding = Math.ceil(em * .23)
  const available = (maxWidth || 8192) - 2 * padding

  // Mild curvature, deterministic across preview, import and undo.
  function rule(x: number, y: number, w: number, h: number, weight: number, opacity: number) {
    const bow = Math.min(em * .055, (w + h) * .022)
    const d = `M${round(x)} ${round(y)}q${round(w / 2 + (h ? bow : 0))} ${round(h / 2 + (w ? bow : 0))} ${round(w)} ${round(h)}`
    return `<path d="${d}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="${round(weight)}" opacity="${opacity}"/>`
  }

  function text(value: string, style: Style, code = false, block = false): Part {
    const { size, color, bold, italic, link, strike } = style
    const font = code ? "mono" : face
    const fontSize = code ? size * .88 : size
    const inset = code && !block ? size * .22 : 0
    const width = glyphs.measure(value, fontSize, font) + inset * 2
    return {
      width, height: 1.14 * size, baseline: .91 * size, gap: !code && !value.trim(),
      paint(x, y) {
        let svg = inset ? background(x, y - .91 * size, width, 1.16 * size, size * .16) : ""
        svg += glyphs.draw(value, x + inset, y, fontSize, font, color, bold, italic)
        if (strike) svg += rule(x, y - size * .35, width, 0, size * .065, .92)
        if (link) svg += rule(x, y + size * .12, width, 0, size * .045, .65)
        return svg
      },
    }
  }

  function split(value: string, style: Style, limit: number, code: boolean, block = false): Part[] {
    const whole = text(value, style, code, block)
    if (whole.width <= limit) return [whole]
    const result: Part[] = []
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" })
    const inset = code && !block ? style.size * .44 : 0
    let chunk = "", width = 0
    for (const { segment } of segmenter.segment(value)) {
      const unit = text(segment, style, code, block).width - inset
      if (chunk && width + unit + inset > limit) {
        result.push(text(chunk, style, code, block))
        width = 0
        chunk = ""
      }
      chunk += segment
      width += unit
    }
    if (chunk) result.push(text(chunk, style, code, block))
    return result
  }

  function formula(value: string, display: boolean, size: number, limit: number, row: number): Part | null {
    const key = (display ? "D" : "I") + value
    if (!formulas.has(key)) {
      if (formulas.size >= 128) throw new RangeError("Too many formulas")
      try {
        formulas.set(key, equationSvg(value, display))
      } catch (error) {
        const detail = formulaError(error)
        diagnostics.push({ line: row, message: m[detail.key].replace("{v}", () => detail.value ?? m.command) })
        formulas.set(key, null)
      }
    }
    const equation = formulas.get(key)
    if (!equation) return null
    const scale = Math.min((display ? 1.18 : 1.04) * size, limit / equation.width)
    const width = equation.width * scale, height = equation.height * scale
    const baseline = height - equation.depth * scale
    // MathJax emits em dimensions and Formel uses font units. Keep their
    // viewBoxes and supply explicit pixel viewports for portable SVG images.
    const svg = equation.svg.replace(/^<svg\b[^>]*>/, tag =>
      `<svg width="${round(width)}" height="${round(height)}" ` +
      tag.slice(4).replace(/\s(?:width|height)="[^"]*"/g, ""))
    return { width, height, baseline, display, paint(x, y) {
      return `<g transform="translate(${round(x)} ${round(y - baseline)})">${svg}</g>`
    } }
  }

  function original(node: RootContent) {
    return source.slice(node.position?.start.offset, node.position?.end.offset)
  }

  function paragraph(nodes: PhrasingContent[], style: Style, limit: number) {
    const parts: (Part | null)[] = []
    function add(value: string, style: Style) {
      for (const [word] of value.replace(/\t/g, "    ").matchAll(words)) {
        if (word === "\n") parts.push(null)
        else parts.push(...split(word, style, limit, false))
      }
    }
    function visit(node: PhrasingContent, style: Style) {
      switch (node.type) {
        case "break": parts.push(null); break
        case "strong": node.children.forEach(n => visit(n, { ...style, bold: true })); break
        case "emphasis": node.children.forEach(n => visit(n, { ...style, italic: true })); break
        case "delete": node.children.forEach(n => visit(n, { ...style, strike: true })); break
        case "link":
        case "linkReference": node.children.forEach(n => visit(n, { ...style, link: true })); break
        // Only the visible label participates in layout. URLs never become
        // hrefs or image sources, and raw HTML only reaches the glyph shaper.
        case "image":
        case "imageReference": add(node.alt || "[image]", style); break
        case "inlineCode": parts.push(...split(node.value, style, limit, true)); break
        case "text":
        case "html": add(node.value, style); break
        case "inlineMath": {
          const raw = original(node)
          const display = raw.startsWith("$$") || raw.startsWith("\\[")
          if (/^\$\d.*\s\$$/.test(raw)) { add(raw, style); break }
          const item = formula(node.value, display, style.size, limit, node.position!.start.line)
          if (item) parts.push(item)
          else add(raw, { ...style, color: "#c92a2a" })
          break
        }
        default: add(original(node), style)
      }
    }
    nodes.forEach(n => visit(n, style))
    return wrap(parts, style.size, limit)
  }

  function codeBlock(value: string, limit: number): Box {
    const dx = em * .68, dy = em * .42
    const content = stack(value.replace(/\t/g, "    ").split("\n").flatMap(row =>
      split(row, baseStyle, Math.max(em, limit - dx * 2), true, true).map(p => line([p], em)),
    ), em * .19)
    const width = content.width + 2 * dx, height = content.height + 2 * dy
    return { width, height, baseline: content.baseline + dy, paint(x, y, span) {
      return background(x, y, span, height, em * .36) + content.paint(x + dx, y + dy, span - dx * 2)
    } }
  }

  function itemMarker(checked: boolean | null | undefined, index: string, x: number, cy: number, indent: number) {
    const cx = x + indent - em * .81
    if (checked != null) {
      const side = em * .66
      const box = `<rect x="${round(cx - side / 2)}" y="${round(cy - side / 2)}" width="${round(side)}" height="${round(side)}" rx="${round(em * .11)}" fill="none" stroke="currentColor" stroke-width="${round(em * .065)}"/>`
      if (!checked) return box
      return box + `<path d="M${round(cx - em * .18)} ${round(cy)}l${round(em * .16)} ${round(em * .17)} ${round(em * .41)} ${round(-em * .48)}" fill="none" stroke="currentColor" stroke-width="${round(em * .09)}" stroke-linejoin="round" stroke-linecap="round"/>`
    }
    if (!index) return `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(em * .135)}" fill="currentColor"/>`
    const left = x + indent - em * .39 - glyphs.measure(index, em, face)
    return glyphs.draw(index, left, cy + em * .34, em, face, color)
  }

  function table(node: Table, limit: number): Box {
    const columns = Math.max(...node.children.map(row => row.children.length))
    if (columns * node.children.length > 1024) throw new RangeError("Table is too large")
    const dx = em * .54, dy = em * .28
    const cells = node.children.map((row, i) => row.children.map(cell =>
      (w: number) => paragraph(cell.children, { ...baseStyle, bold: i === 0 }, w)))
    const widths = Array.from({ length: columns }, (_, i) =>
      Math.max(em, ...cells.map(row => row[i]?.(limit).width ?? 0)))
    // Give short columns their natural width before wrapping long cells.
    const pending = widths.map((_, i) => i).sort((a, b) => widths[a] - widths[b])
    let remaining = limit - columns * dx * 2
    for (const [i, col] of pending.entries()) {
      widths[col] = Math.min(widths[col], Math.max(em, remaining / (columns - i)))
      remaining -= widths[col]
    }
    const rows = cells.map(row => row.map((cell, i) => cell(widths[i])))
    rows.forEach(row => row.forEach((b, i) => { widths[i] = Math.max(b.width, widths[i]) }))
    const heights = rows.map(row => Math.max(...row.map(b => b.height)) + 2 * dy)
    const width = widths.reduce((w, n) => w + n + 2 * dx, 0)
    const height = heights.reduce((h, n) => h + n, 0)
    return { width, height, baseline: rows[0][0].baseline + dy, paint(x, y) {
      let svg = background(x, y, width, heights[0], em * .16)
      let left = x
      for (const [i, w] of widths.entries()) {
        if (i) svg += rule(left, y, 0, height, em * .046, .28)
        left += w + 2 * dx
      }
      rows.forEach((row, i) => {
        let left = x + dx
        if (i) svg += rule(x, y, width, 0, em * .05, i === 1 ? .6 : .28)
        row.forEach((b, j) => {
          const align = node.align?.[j]
          const offset = align === "right" ? 1 : align === "center" ? .5 : 0
          svg += b.paint(left + (widths[j] - b.width) * offset, y + (heights[i] - b.height) / 2, b.width)
          left += widths[j] + 2 * dx
        })
        y += heights[i]
      })
      return svg
    } }
  }

  function block(node: RootContent, limit: number): Box | undefined {
    switch (node.type) {
      case "paragraph": return paragraph(node.children, baseStyle, limit)
      case "heading": {
        const size = em * [1.62, 1.4, 1.23, 1.12, 1.05, 1][node.depth - 1]
        return paragraph(node.children, { size, color, bold: true }, limit)
      }
      case "code": return codeBlock(node.value, limit)
      case "math": {
        const raw = original(node)
        const fence = raw.match(/^\${2,}/)?.[0]
        const line = node.position!.start.line
        if (fence && !raw.slice(fence.length).trimEnd().endsWith(fence)) {
          diagnostics.push({ line, message: m.missingEnd.replace("{v}", () => fence) })
        } else {
          const item = formula(node.value, true, em, limit, line)
          if (item) return centered(item)
        }
        return paragraph([{ type: "text", value: raw }], { ...baseStyle, color: "#c92a2a" }, limit)
      }
      case "table": return table(node, limit)
      case "thematicBreak":
        return { width: Math.min(6 * em, limit), height: em * .32, baseline: em * .16,
          paint: (x, y, span) => rule(x, y + em * .16, span, 0, em * .08, .56) }
      case "blockquote": {
        const indent = em * .82
        const body = blocks(node.children, Math.max(em, limit - indent), em * .39)
        return { ...body, width: body.width + indent, paint(x, y, span) {
          return rule(x + em * .12, y, 0, body.height, em * .16, .63) +
            body.paint(x + indent, y, span - indent)
        } }
      }
      case "list": {
        const indices = node.children.map((_, i) => node.ordered ? `${(node.start ?? 1) + i}.` : "")
        const indent = Math.max(1.21 * em, ...indices.map(index => glyphs.measure(index, em, face) + em * .48))
        return stack(node.children.map((child, i) => {
          const body = blocks(child.children, Math.max(em, limit - indent), em * .29)
          return { ...body, width: body.width + indent, paint(x, y, span) {
            return itemMarker(child.checked, indices[i], x, y + body.baseline - em * .34, indent) +
              body.paint(x + indent, y, span - indent)
          } }
        }), (node.spread ? .5 : .3) * em)
      }
      case "definition": return
      default: return paragraph([{ type: "text", value: original(node) }], baseStyle, limit)
    }
  }

  function blocks(nodes: RootContent[], limit: number, gap: number) {
    const boxes = nodes.map(n => block(n, limit)).filter((box): box is Box => !!box)
    return boxes.length ? stack(boxes, gap) : line([], em)
  }

  const content = blocks(tree.children, available, em * .55)
  const width = Math.ceil(round(content.width + 2 * padding))
  const height = Math.ceil(content.height + 2 * padding)
  if (width > 8192 || height > 8192 || width * height > 16_777_216) throw new RangeError("Markdown dimensions are too large")
  const body = content.paint(padding, padding, content.width)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" color="${color}" fill="currentColor"><defs>${glyphs.defs()}</defs>${body}</svg>`
  if (svg.length > 4_194_304) throw new RangeError("Markdown SVG is too large")
  return { svg, width, height, diagnostics }
}
