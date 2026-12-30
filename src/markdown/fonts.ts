import outlines from "./fonts/outlines.gz?url&inline"

// See scripts/build-markdown-fonts.py for the matching encoder. One em is 256 units.
// Load and index only on the first Markdown render, then decode on use.
const em = 256
type Face = "hand" | "mono"
type Glyph = { advance: number; points: Uint8Array; path?: string }
type Font = Map<number, Glyph>

async function loadFonts() {
  const raw = atob(outlines.slice(outlines.indexOf(",") + 1))
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
  const data = new DataView(await new Response(stream).arrayBuffer())
  let offset = 0
  function word() {
    const value = data.getUint16(offset, true)
    offset += 2
    return value
  }
  function font() {
    const map: Font = new Map()
    const count = word()
    for (let i = 0; i < count; i++) {
      const code = word()
      const advance = word()
      const length = word()
      map.set(code, { advance, points: new Uint8Array(data.buffer, offset, length) })
      offset += length
    }
    return map
  }
  return { hand: font(), mono: font(), cjk: font() }
}

let fonts: ReturnType<typeof loadFonts> | undefined
const unzigzag = (n: number) => n % 2 ? -(n + 1) / 2 : n / 2
type Point = { x: number; y: number; on: boolean }
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true })

function path(points: Uint8Array) {
  let offset = 0, x = 0, y = 0
  function read() {
    let value = 0, bits = 0
    do {
      value |= (points[offset] & 127) << bits
      bits += 7
    } while (points[offset++] & 128)
    return value
  }
  let d = ""
  while (offset < points.length) {
    const length = read()
    const contour: Point[] = []
    for (let i = 0; i < length; i++) {
      const value = read()
      x += unzigzag(value >> 1)
      y += unzigzag(read())
      contour.push({ x, y, on: Boolean(value & 1) })
    }
    // TrueType inserts an implied midpoint between consecutive off-curve
    // points, including the pair that straddles the contour's seam.
    const first = contour[0], last = contour[length - 1]
    if (!first.on) contour.unshift(last.on ? contour.pop()! : midpoint(last, first))
    d += `M${contour[0].x} ${contour[0].y}`
    for (let j = 1; j < contour.length; j++) {
      const p = contour[j]
      if (p.on) {
        d += `L${p.x} ${p.y}`
      } else {
        const next = contour[j + 1] ?? contour[0]
        const end = next.on ? next : midpoint(p, next)
        d += `Q${p.x} ${p.y} ${end.x} ${end.y}`
        if (next.on) j++
      }
    }
    d += "Z"
  }
  return d
}

function fallbackAdvance(char: string) {
  if (/[\p{Mark}\p{Cf}]/u.test(char)) return 0
  return char.codePointAt(0)! >= 0x2e80 ? em : Math.round(em * 0.6)
}

export async function createGlyphs() {
  const family = await (fonts ??= loadFonts())
  const definitions = new Map<string, string>()

  function get(code: number, face: Face) {
    return family[face].get(code) ?? (face === "hand" ? family.cjk.get(code) : undefined)
  }

  function measure(text: string, size: number, face: Face) {
    let width = 0
    for (const char of text.normalize()) {
      width += get(char.codePointAt(0)!, face)?.advance ?? fallbackAdvance(char)
    }
    return width * size / em
  }

  function draw(text: string, x: number, baseline: number, size: number, face: Face,
                color: string, bold = false, italic = false) {
    let offset = 0, body = "", fallback = "", start = 0
    function flush() {
      if (!fallback) return
      const width = offset - start
      const length = width ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : ""
      body += `<text x="${start}" font-family="system-ui,sans-serif" font-size="${em}"${length}>${fallback}</text>`
      fallback = ""
    }
    for (const char of text.normalize()) {
      const cp = char.codePointAt(0)!
      const glyph = get(cp, face)
      if (!glyph) {
        // Keep runs of other scripts together for platform text shaping.
        if (!fallback) start = offset
        const valid = cp >= 32 && !(cp >= 0xd800 && cp <= 0xdfff) && cp !== 0xfffe && cp !== 0xffff
        fallback += `&#${valid ? cp : 0xfffd};`
        offset += fallbackAdvance(char)
        continue
      }
      flush()
      if (glyph.points.length) {
        const id = `xee-md-v1-${face[0]}-${cp.toString(36)}`
        if (!definitions.has(id)) {
          glyph.path ??= path(glyph.points)
          definitions.set(id, `<path id="${id}" d="${glyph.path}"/>`)
        }
        body += `<use href="#${id}" x="${offset}"/>`
      }
      offset += glyph.advance
    }
    flush()
    if (!body) return ""
    const fill = /^(?:#[a-f\d]{3,8}|[a-z]+)$/i.test(color) ? color : "currentColor"
    const stroke = bold ? ` stroke="${fill}" stroke-width="5" stroke-linejoin="round"` : ""
    const transform = `translate(${+x.toFixed(2)} ${+baseline.toFixed(2)}) scale(${+(size / em).toFixed(6)})${italic ? " skewX(-11)" : ""}`
    return `<g transform="${transform}" fill="${fill}"${stroke}>${body}</g>`
  }

  return { measure, draw, defs: () => [...definitions.values()].join("") }
}
