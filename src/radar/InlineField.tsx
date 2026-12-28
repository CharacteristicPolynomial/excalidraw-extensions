import { useMessages, format } from "../i18n"
import { useLayoutEffect, useRef, useState } from "react"
import { FONT_FAMILY } from "@excalidraw/excalidraw"
import type { AppState } from "@excalidraw/excalidraw/types"
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types"
import { clamp, screen } from "./position"

export type Field = { role: "label" | "value"; index: number }

export function InlineField({ element, state, field, onFinish, onPreview }: {
  element: ExcalidrawTextElement
  state: AppState
  field: Field
  onFinish(value: string | null, advance: boolean): void
  onPreview(value: string | null): void
}) {
  const m = useMessages()
  const input = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  const numeric = field.role === "value"
  const [value, setValue] = useState(element.text)
  const valid = numeric ? /^\d{1,3}$/.test(value) && Number(value) <= 100 : !!value.trim()
  const origin = screen(element, state)
  const size = Math.max(12, element.fontSize * state.zoom.value)
  const height = Math.max(18, size * element.lineHeight)
  const width = element.width * state.zoom.value
  const font = Object.entries(FONT_FAMILY).find(([, id]) => id === element.fontFamily)?.[0] ?? "Excalifont"
  const anchor = clamp(origin.x + (numeric ? 0 : width), 6, state.width - 6)
  const room = numeric ? state.width - anchor - 4 : anchor - 4

  useLayoutEffect(() => {
    const node = input.current!
    node.focus({ preventScroll: true })
    node.select()
    function outside(e: PointerEvent) {
      if (e.target instanceof Element && e.target.closest(".xee-completion")) return
      if (e.target !== node && document.activeElement === node) node.blur()
    }
    document.addEventListener("pointerdown", outside, true)
    return () => document.removeEventListener("pointerdown", outside, true)
  }, [])

  function finish(cancel = false, advance = false) {
    if (done.current) return
    done.current = true
    onFinish(!cancel && valid ? value : null, advance)
  }
  const available = Math.max(42, room)
  return <input ref={input} className="xee-inline" data-xee-complete={numeric ? undefined : "label"}
    type="text" autoComplete="off" spellCheck={false}
    aria-label={format(numeric ? m.editValue : m.editLabel, field.index + 1)}
    aria-invalid={!valid} inputMode={numeric ? "numeric" : "text"}
    maxLength={numeric ? 3 : 40} value={value}
    style={{
      top: clamp(origin.y + (element.height * state.zoom.value - height) / 2, 1, state.height - height - 2),
      ...(numeric ? { left: Math.min(anchor - 2, state.width - 44) } :
        { right: Math.min(state.width - anchor - 2, state.width - 44) }),
      minWidth: Math.min(available, Math.max(width + 4, size + 4)), maxWidth: available,
      textAlign: numeric ? "left" : "right", height, fontSize: size, lineHeight: element.lineHeight,
      fontFamily: '"' + font + '", Xiaolai, "Microsoft YaHei", sans-serif',
      background: state.viewBackgroundColor, color: element.strokeColor,
      filter: state.theme === "dark" ? "invert(93%) hue-rotate(180deg)" : undefined,
    }}
    onChange={e => {
      const text = e.target.value
      setValue(text)
      const ok = numeric ? /^\d{1,3}$/.test(text) && Number(text) <= 100 : !!text.trim()
      onPreview(ok ? text : null)
    }}
    onPointerDown={e => e.stopPropagation()} onBlur={() => finish()}
    onCut={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}
    onKeyUp={e => e.stopPropagation()}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === "Enter" || e.key === "Escape" || e.key === "Tab") {
        e.preventDefault()
        finish(e.key === "Escape", e.key === "Tab" && valid)
      }
    }} />
}
