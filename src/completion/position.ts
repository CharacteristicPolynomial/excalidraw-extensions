export type Editor = HTMLInputElement | HTMLTextAreaElement

// A textarea exposes the offset but not a caret rectangle. Lay out a hidden
// copy with the same line breaks, alignment, scrolling and canvas transform.
function caretRect(editor: Editor, offset: number) {
  const css = getComputedStyle(editor)
  const box = document.createElement("div")
  const marker = document.createElement("span")
  for (const key of ["font", "font-kerning", "font-variant-numeric", "line-height", "letter-spacing",
    "tab-size", "word-spacing", "word-break", "overflow-wrap", "white-space", "direction",
    "text-align", "text-indent", "padding", "transform", "transform-origin"]) {
    box.style.setProperty(key, css.getPropertyValue(key))
  }
  Object.assign(box.style, {
    visibility: "hidden", position: "fixed", left: "0", top: "0", pointerEvents: "none",
    width: editor.clientWidth + "px", height: editor.clientHeight + "px", boxSizing: "border-box",
    overflow: "hidden", whiteSpace: editor instanceof HTMLInputElement ? "pre" : css.whiteSpace,
  })
  marker.textContent = "\u200b"
  box.append(editor.value.slice(0, offset), marker, editor.value.slice(offset))
  editor.ownerDocument.body.append(box)
  box.scrollLeft = editor.scrollLeft
  box.scrollTop = editor.scrollTop
  const origin = box.getBoundingClientRect()
  const caret = marker.getBoundingClientRect()
  const rect = editor.getBoundingClientRect()
  box.remove()
  const x = rect.left + editor.clientLeft + caret.left - origin.left
  const top = rect.top + editor.clientTop + caret.top - origin.top
  return { x, top, bottom: top + caret.height }
}

export function positionMenu(menu: HTMLElement, editor: Editor, caret: number) {
  const point = caretRect(editor, caret)
  const bounds = menu.parentElement!.getBoundingClientRect()
  const left = Math.max(bounds.left, 0) + 6
  const right = Math.min(bounds.right, window.innerWidth) - 6
  const top = Math.max(bounds.top, 0) + 6
  const bottom = Math.min(bounds.bottom, window.innerHeight) - 6
  const below = bottom - point.bottom - 6
  const above = point.top - top - 6
  const flip = below < menu.scrollHeight + 2 && above > below
  menu.style.maxWidth = Math.max(0, right - left) + "px"
  menu.style.maxHeight = Math.max(0, flip ? above : below) + "px"
  menu.style.left = Math.max(left, Math.min(point.x - 10, right - menu.offsetWidth)) - bounds.left + "px"
  menu.style.top = (flip ? point.top - menu.offsetHeight - 6 : point.bottom + 6) - bounds.top + "px"
  menu.style.visibility = "visible"
}
