import { MathJaxTexFont } from "@mathjax/mathjax-tex-font/js/svg.js"
import { liteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js"
import type { LiteElement } from "@mathjax/src/js/adaptors/lite/Element.js"
import { HTMLHandler } from "@mathjax/src/js/handlers/html/HTMLHandler.js"
import { TeX } from "@mathjax/src/js/input/tex.js"
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js"
import "@mathjax/src/js/input/tex/color/ColorConfiguration.js"
import "@mathjax/src/js/input/tex/textmacros/TextMacrosConfiguration.js"
import { Configuration } from "@mathjax/src/js/input/tex/Configuration.js"
import { CommandMap } from "@mathjax/src/js/input/tex/TokenMap.js"
import BaseMethods from "@mathjax/src/js/input/tex/base/BaseMethods.js"
import { ColorModel } from "@mathjax/src/js/input/tex/color/ColorUtil.js"
import { SVG } from "@mathjax/src/js/output/svg.js"
import { STATE } from "@mathjax/src/js/core/MathItem.js"
import { MathMLVisitor } from "@mathjax/src/js/core/MmlTree/MathMLVisitor.js"
import type { MmlNode } from "@mathjax/src/js/core/MmlTree/MmlNode.js"
import type TexError from "@mathjax/src/js/input/tex/TexError.js"
import { handwrittenSvg } from "./formel"

// A private, detached document. No page typesetting, global handler, CDN,
// auto-loading TeX packages or shared SVG font cache.
const adaptor = liteAdaptor()
// Accept \emph directly in math as well as inside a \text argument.
new CommandMap("xee-emphasis", { emph: [BaseMethods.HBox, null, "italic"] })
Configuration.create("xee-emphasis", { handler: { macro: ["xee-emphasis"] } })
const tex = new TeX({
  packages: ["base", "ams", "color", "textmacros", "xee-emphasis"], maxBuffer: 8192, maxMacros: 1000,
  formatError: (jax: TeX<unknown, unknown, unknown>, error: TexError) => {
    // Each nested argument may have its own cursor. Only trust positions
    // when the parent still contains the unexpanded argument verbatim.
    const stack = jax.parseOptions.parsers
    let end: number | undefined = stack[0]?.i
    for (let i = 1; i < stack.length && end !== undefined; i++) {
      const parent = stack[i]
      const sub = stack[i - 1].string
      const start = parent.string.lastIndexOf(sub, parent.i - sub.length)
      end = start < 0 ? undefined : start + end
    }
    throw Object.assign(new Error(error.message), { id: error.id, input: stack.at(-1)?.string, end })
  },
})
function reset() {
  tex.reset()
  // \definecolor is local to the formula, including between different canvases.
  tex.parseOptions.packageData.set("color", { model: new ColorModel() })
}
function fail(_document: unknown, _math: unknown, error: Error): never { throw error }
const math = new HTMLHandler(adaptor).create("", {
  InputJax: tex, OutputJax: new SVG({ fontData: MathJaxTexFont, fontCache: "none" }),
  compileError: fail, typesetError: fail,
})

// Build detached, namespaced MathML without passing markup from a drawing
// through an HTML parser. Only layout attributes can reach the live page.
const tokens = new Set(("math mi mn mo ms mtext mspace mrow mfrac msqrt mroot mstyle " +
  "mpadded mphantom msub msup msubsup munder mover munderover mmultiscripts " +
  "mprescripts none mtable mtr mtd").split(" "))
const layoutAttrs = new Set(("display displaystyle scriptlevel mathvariant mathcolor mathbackground accent accentunder " +
  "columnalign rowalign columnspacing rowspacing lspace rspace stretchy symmetric " +
  "fence separator form largeop movablelimits linethickness width height depth " +
  "voffset minsize maxsize").split(" "))

class FormulaVisitor extends MathMLVisitor {
  count = 0
  needsSvg = false
  visitXMLNode(): never { throw new Error("Unsupported content") }
  visitHtmlNode(): never { throw new Error("Unsupported content") }
  visitDefault(node: MmlNode, parent: Element) {
    const tag = this.getKind(node)
    if (!tokens.has(tag) || ++this.count > 4096) throw new Error("Unsupported math layout")
    const element = this.document.createElementNS("http://www.w3.org/1998/Math/MathML", tag)
    for (const [key, value] of Object.entries(this.getAttributeList(node))) {
      if (!layoutAttrs.has(key)) continue
      // Browsers ignore most mathvariant values. Keep distinct alphabets
      // such as blackboard bold and calligraphic in the SVG renderer.
      if (key === "mathvariant" && value !== "normal" && (value !== "italic" || tag === "mtext")) this.needsSvg = true
      const attr = String(value)
      if ((key === "mathcolor" || key === "mathbackground") && !safeColor(attr)) throw new Error("Invalid color")
      if (attr.length > 512 || /url\s*\(/i.test(attr)) continue
      if (/^(width|height|depth|voffset|minsize|maxsize|lspace|rspace|linethickness)$/.test(key)
        && Math.abs(parseFloat(attr)) > 350) throw new Error("Invalid bounds")
      element.setAttribute(key, attr)
    }
    for (const child of node.childNodes) this.visitNode(child, element)
    parent.appendChild(element)
  }
}

function safeColor(value: string) {
  return /^(?:[a-z]{1,32}|#[0-9a-f]{3}|#[0-9a-f]{6})$/i.test(value)
}

export function validate(latex: string, display: boolean) {
  reset()
  return math.convert(latex, { display, end: STATE.COMPILED }) as MmlNode
}

export function equationSvg(latex: string, display: boolean) {
  if (typeof document !== "undefined") {
    const tree = validate(latex, display)
    const visitor = new FormulaVisitor()
    const node = visitor.visitTree(tree, document)
    // CuteNote 0.2.0 shares outlines between these Greek variants. Preserve
    // notation when a formula distinguishes both members of a pair.
    const text = node.textContent ?? ""
    const distinct = ["πϖ", "θϑ", "φϕ", "εϵ", "ρϱ", "κϰ"].some(([a, b]) => text.includes(a) && text.includes(b))
    if (!visitor.needsSvg && !distinct && node.hasChildNodes()) {
      const rendered = handwrittenSvg(node)
      if (rendered) {
        const { node: outline, ...metrics } = rendered
        return { svg: new XMLSerializer().serializeToString(outline), ...metrics }
      }
    }
  }
  return typeset(latex, display)
}

// Only keep inert geometry. MathJax repeats the source on many nested
// data-latex attributes, which is unnecessary and can produce invalid XML.
const shapes = new Set(["svg", "g", "path", "rect", "text", "line", "polygon", "polyline", "circle"])
const attributes = new Set(["xmlns", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "data-c",
  "d", "transform", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "fill", "fill-rule",
  "points", "cx", "cy", "r", "font-size", "font-style", "font-weight", "text-anchor"])
function clean(node: LiteElement) {
  if (!shapes.has(node.kind)) throw new Error("Unsupported layout")
  for (const [key, value] of Object.entries(node.attributes)) {
    if ((key === "fill" || key === "stroke") && !safeColor(String(value))) throw new Error("Invalid color")
    if (!attributes.has(key) || /url\s*\(|[<>&"]/i.test(String(value))) adaptor.removeAttribute(node, key)
  }
  for (const child of node.children) if ("attributes" in child) clean(child)
}

export function typeset(latex: string, display = true) {
  reset()
  // Inline MathJax can split one expression into separate SVGs at operators.
  // Use one display box with text-style sizing for an inline run.
  const container = math.convert(display ? latex : "\\textstyle " + latex,
    { display: true, containerWidth: 100000, em: 22, ex: 10 })
  const svg = adaptor.tags(container, "svg")[0]
  if (!svg) throw new Error("Empty formula")
  const [x, y, w, h] = adaptor.getAttribute(svg, "viewBox").split(/\s+/).map(Number)
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0 || w > 350000 || h > 100000) {
    throw new Error("Invalid bounds")
  }
  clean(svg)
  // The viewBox is in thousandths of an em. Leave room for italic overhangs.
  const pad = 120
  const width = (w + 2 * pad) / 1000
  const height = (h + 2 * pad) / 1000
  adaptor.setAttribute(svg, "viewBox", [x - pad, y - pad, w + pad * 2, h + pad * 2].join(" "))
  adaptor.setAttribute(svg, "width", width + "em")
  adaptor.setAttribute(svg, "height", height + "em")
  const xml = adaptor.serializeXML(svg)
  if (xml.length > 1_000_000) throw new Error("Formula too large")
  return { svg: xml, width, height, depth: (y + h + pad) / 1000 }
}
