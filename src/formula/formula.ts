import { MathJaxTexFont } from "@mathjax/mathjax-tex-font/js/svg.js"
import { liteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js"
import type { LiteElement } from "@mathjax/src/js/adaptors/lite/Element.js"
import { HTMLHandler } from "@mathjax/src/js/handlers/html/HTMLHandler.js"
import { TeX } from "@mathjax/src/js/input/tex.js"
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js"
import { SVG } from "@mathjax/src/js/output/svg.js"

// A private, detached document. No page typesetting, global handler, CDN,
// auto-loading TeX packages or shared SVG font cache.
const adaptor = liteAdaptor()
const tex = new TeX({
  packages: ["base", "ams"], maxBuffer: 8192, maxMacros: 1000,
  formatError: (_jax: unknown, error: Error) => { throw error },
})
function fail(_document: unknown, _math: unknown, error: Error): never { throw error }
const math = new HTMLHandler(adaptor).create("", {
  InputJax: tex, OutputJax: new SVG({ fontData: MathJaxTexFont, fontCache: "none" }),
  compileError: fail, typesetError: fail,
})

// Only keep inert geometry. MathJax repeats the source on many nested
// data-latex attributes, which is unnecessary and can produce invalid XML.
const shapes = new Set(["svg", "g", "path", "rect", "text", "line", "polygon", "polyline", "circle"])
const attributes = new Set(["xmlns", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "data-c",
  "d", "transform", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "fill", "fill-rule",
  "points", "cx", "cy", "r", "font-size", "font-style", "font-weight", "text-anchor"])
function clean(node: LiteElement) {
  if (!shapes.has(node.kind)) throw new Error("Unsupported layout")
  for (const [key, value] of Object.entries(node.attributes)) {
    if (!attributes.has(key) || /url\s*\(|[<>&"]/i.test(String(value))) adaptor.removeAttribute(node, key)
  }
  for (const child of node.children) if ("attributes" in child) clean(child)
}

export function typeset(latex: string, display = true) {
  tex.reset()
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
