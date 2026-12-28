import { initSync, MathRenderer } from "@manuel-rhdt/formel-wasm"
import binary from "@manuel-rhdt/formel-wasm/formel_wasm_bg.wasm?url&inline"
import font from "./fonts/CuteNote-Regular.ttf?url&inline"

// The library build inlines both files. No URL loader, automatic font
// discovery or page-wide typesetting, even on the first offline edit.
function bytes(data: string) {
  if (!data.startsWith("data:") || !data.includes(";base64,")) throw new Error("Expected embedded data")
  const raw = atob(data.slice(data.indexOf(",") + 1))
  const array = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; ++i) array[i] = raw.charCodeAt(i)
  return array
}

function initialize() {
  initSync({ module: bytes(binary) })
  const renderer = new MathRenderer(bytes(font))
  // A missing character is rendered as the font's .notdef outline. Obtain it
  // from the same font using an unassigned code point, not a hard-coded path.
  const probe = renderer.render("<math><mtext>\u0378</mtext></math>", false)
  try {
    const missing = new DOMParser().parseFromString(probe.svg, "image/svg+xml")
      .querySelector("path")?.getAttribute("d")
    if (!missing) throw new Error("Missing glyph sentinel")
    return { renderer, missing }
  } catch (error) {
    renderer.free()
    throw error
  } finally {
    probe.free()
  }
}

let engine: ReturnType<typeof initialize> | null | undefined

const geometry = new Set(["viewBox", "width", "height", "transform", "x", "y", "d", "rx", "ry",
  "x1", "x2", "y1", "y2", "stroke-width", "stroke-linejoin", "stroke-linecap"])
const allowedShapes = new Set(["svg", "path", "rect", "g", "line"])
const svgNS = "http://www.w3.org/2000/svg"

// Formel also writes a selectable text copy. Only import the visible geometry.
// Source text and selection belong to the native Excalidraw text element.
function outlines(xml: string, missing: string) {
  if (xml.length > 1_000_000) return
  const svg = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement
  if (svg.namespaceURI !== svgNS || svg.localName !== "svg") return
  svg.querySelectorAll("text,title,desc").forEach(node => node.remove())
  if (!svg.querySelector("path,rect,line")) return
  for (const node of [svg, ...svg.querySelectorAll("*")]) {
    if (node.namespaceURI !== svgNS || !allowedShapes.has(node.localName)) return
    if (node.getAttribute("d") === missing) return
    for (const attr of [...node.attributes]) {
      if (attr.name === "xmlns" && attr.value === svgNS) continue
      if (attr.name === "fill" || attr.name === "stroke") {
        if (!/^(?:black|none|transparent|#[a-f0-9]{6}|rgb\([\d., ]+\))$/i.test(attr.value)) return
        if (node.parentNode === svg && attr.value === "black") attr.value = "currentColor"
      } else if (!geometry.has(attr.name)) node.removeAttributeNode(attr)
    }
  }
  svg.setAttribute("data-xee-formel", "")
  return document.importNode(svg, true)
}

export function handwrittenSvg(math: Node) {
  if (engine === undefined) {
    try { engine = initialize() } catch { engine = null } // e.g. WebAssembly disabled by the host
  }
  if (!engine) return
  try {
    const result = engine.renderer.render(new XMLSerializer().serializeToString(math), false)
    try {
      const width = result.width / result.units_per_em
      const height = result.height / result.units_per_em
      const depth = height - result.baseline / result.units_per_em
      if (!(width > 0 && width <= 350 && height > 0 && height <= 100 && Math.abs(depth) <= 100)) return
      const node = outlines(result.svg, engine.missing)
      if (node) return { node, width, height, depth }
    } finally {
      result.free()
    }
  } catch {
    // A parser/layout discrepancy must not invalidate a valid TeX expression.
    return
  }
}
