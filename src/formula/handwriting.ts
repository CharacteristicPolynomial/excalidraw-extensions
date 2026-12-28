import { useLayoutEffect, type RefObject } from "react"

// check() inspects the current font set without initiating a download.
// Check the actual characters, since a font may be split by unicode range.
export function availableFamily(font: string, text: string) {
  return [font, "Xiaolai"].filter(name => text && document.fonts?.check('20px "' + name + '"', text))
    .map(name => '"' + name + '"').concat("system-ui", "sans-serif").join(", ")
}

// Typing "\pi" does not load the Greek font subset. Draw three pen strokes
// in MathJax's 573-unit advance so scripts, fractions and kerning stay intact.
export function drawHandwrittenPi(svg: Element) {
  for (const path of svg.querySelectorAll('path[data-c="1D70B"], path[data-c="3C0"]')) {
    path.setAttribute("d", "M49 351 C143 443 360 336 524 410 " +
      "M218 380 C209 272 170 124 104 38 " +
      "M405 392 C382 268 333 159 370 73 Q411 -5 497 91")
    path.setAttribute("stroke", "currentColor")
    path.setAttribute("stroke-width", "84")
    path.setAttribute("stroke-linecap", "round")
    path.setAttribute("fill", "none")
  }
}

// Substitute Latin letters and digits from the drawing font. Keep stretchy
// operators, uppercase Pi and variant pi distinct.
export function useHandwriting(host: RefObject<HTMLElement>, enabled: boolean, font: string, equation: object, fontsVersion: number) {
  useLayoutEffect(() => {
    const root = host.current
    if (!enabled || !root || !document.fonts) return
    let live = true
    const replacements = new Map<SVGTextElement, SVGPathElement>()
    void document.fonts.ready.then(fonts => {
      if (!live || !fonts.check('20px "' + font + '"', "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")) return
      const glyphs = []
      for (const path of root!.querySelectorAll<SVGPathElement>("path[data-c]")) {
        const code = Number.parseInt(path.dataset.c!, 16)
        if (!((code >= 0x1d434 && code <= 0x1d467) || code === 0x210e ||
              (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122))) continue
        const letter = String.fromCodePoint(code).normalize("NFKC")
        if (!/^[a-zA-Z0-9]$/.test(letter)) continue
        const box = path.getBBox()
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text")
        text.setAttribute("font-family", font)
        text.setAttribute("font-size", "1000")
        text.textContent = letter
        glyphs.push({ path, box, text, letter })
      }
      for (const { path, text } of glyphs) {
        path.replaceWith(text)
        replacements.set(text, path)
      }
      for (const { text, box, letter } of glyphs) {
        const advance = text.getComputedTextLength()
        const scale = Math.min(1, (box.width + (letter === "1" ? 154 : 43)) / Math.max(advance, 1))
        const x = box.x + (box.width - scale * advance) / 2
        text.setAttribute("transform", "translate(" + x + ",0) scale(" + scale + "," + -scale + ")")
      }
    }).catch(() => {}) // The original vector glyphs are already available offline.
    return () => {
      live = false
      for (const [text, path] of replacements) text.replaceWith(path)
    }
  }, [host, enabled, font, equation, fontsVersion])
}
