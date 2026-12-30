import { useMessages } from "../i18n"
import { memo, useId, useLayoutEffect, useRef, useState } from "react"
import type { Session } from "../core/session"
import { MarkdownPreview } from "../markdown/MarkdownPreview"
import { insertion, suggestions, type Command, type Query } from "./commands"
import { positionMenu, type Editor } from "./position"
import "./completion.css"

type Menu = { editor: Editor; query: Query; selected: number }

function owns(session: Session, target: EventTarget | null): target is Editor {
  return session.markdown.isEditing() && target instanceof HTMLTextAreaElement &&
    target === target.ownerDocument.activeElement
}

// Use the browser's editing transaction when available so Ctrl+Z inside
// the textarea restores the typed prefix. Fall back to a plain input event.
function replace(editor: Editor, start: number, end: number, text: string) {
  editor.setSelectionRange(start, end)
  if (editor.ownerDocument.execCommand?.("insertText", false, text)) return
  editor.setRangeText(text, start, end, "end")
  editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: text }))
}

function current({ editor, query }: Menu) {
  return editor.isConnected && editor.ownerDocument.activeElement === editor &&
    editor.value === query.value && editor.selectionStart === query.caret && editor.selectionEnd === query.caret
}

export function Completion({ session }: { session: Session }) {
  const m = useMessages()
  const id = useId()
  const host = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const accept = useRef<(index: number) => void>(() => {})
  useLayoutEffect(() => {
    const root = host.current!.parentElement!
    const doc = root.ownerDocument
    let active: Menu | null = null
    let composing = false
    let inserting = false
    // Right-hand suffixes remain stable while an argument grows, even if
    // another snippet is expanded inside it.
    let stops: string[] = []
    function show(next: Menu | null) {
      if (active === next) return
      active = next
      setMenu(next)
    }
    function reset() {
      show(null)
      stops = []
      composing = false
    }
    function input(event: Event) {
      const editor = event.target
      if (inserting || !owns(session, editor)) return
      const caret = editor.selectionStart
      if (composing || (event as InputEvent).isComposing || caret === null || caret !== editor.selectionEnd ||
          editor !== doc.activeElement || session.api.getAppState().viewModeEnabled) return show(null)
      if (stops.length && editor.value.slice(caret) !== stops[0]) stops = []
      const query = suggestions(editor.value, caret)
      show(query?.items.length ? { editor, query, selected: 0 } : null)
    }
    accept.current = index => {
      if (!active || !current(active)) return reset()
      const { editor, query } = active
      const plan = insertion(query, query.items[index])
      show(null)
      inserting = true
      try {
        replace(editor, plan.start, plan.end, plan.text)
      } finally {
        inserting = false
      }
      const [first] = plan.stops
      editor.setSelectionRange(first, first)
      if (plan.stops.length > 1) stops = [...plan.stops.map(n => editor.value.slice(n)), ...stops.slice(1)]
    }
    function keydown(event: KeyboardEvent) {
      const editor = event.target
      if (!owns(session, editor) || composing || event.isComposing || event.keyCode === 229) return
      const key = event.key
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (active && !current(active)) reset()
      const confirm = key === "Tab" || key === "Enter"
      if (active && (confirm || key === "ArrowUp" || key === "ArrowDown" || key === "Escape")) {
        event.preventDefault()
        event.stopPropagation()
        if (key === "Escape") return show(null)
        if (confirm) return accept.current(active.selected)
        const length = active.query.items.length
        show({ ...active, selected: (active.selected + (key === "ArrowUp" ? -1 : 1) + length) % length })
      } else if (key === "Tab" && stops.length > 1 && editor.selectionStart === editor.selectionEnd &&
          editor.value.slice(editor.selectionStart!) === stops[0]) {
        event.preventDefault()
        event.stopPropagation()
        stops.shift()
        const next = editor.value.length - stops[0].length
        editor.setSelectionRange(next, next)
        if (stops.length === 1) stops = []
      } else if (["ArrowLeft", "ArrowRight", "Home", "End", "Enter", "Escape", "Tab"].includes(key)) reset()
    }
    function pointer(event: Event) {
      if (!host.current?.contains(event.target as Node)) reset()
    }
    function composition(event: Event) {
      if (!owns(session, event.target)) return
      composing = event.type === "compositionstart"
      show(null)
    }
    function selection() {
      if (active && !current(active)) reset()
    }
    const listeners = new AbortController()
    const options = { capture: true, signal: listeners.signal }
    root.addEventListener("input", input, options)
    root.addEventListener("keydown", keydown, options)
    root.addEventListener("pointerdown", pointer, options)
    root.addEventListener("focusout", reset, options)
    root.addEventListener("compositionstart", composition, options)
    root.addEventListener("compositionend", composition, options)
    doc.addEventListener("selectionchange", selection, options)
    return () => listeners.abort()
  }, [session])

  const list = useRef<HTMLDivElement>(null)
  const editor = menu?.editor
  const query = menu?.query
  useLayoutEffect(() => {
    if (!editor || !query) return
    const node = list.current!
    const move = () => positionMenu(node, editor, query.caret)
    move()
    const resize = new ResizeObserver(move)
    resize.observe(editor)
    resize.observe(host.current!)
    const observer = new MutationObserver(move)
    observer.observe(editor, { attributes: true, attributeFilter: ["style"] })
    window.addEventListener("scroll", move, true)
    return () => {
      window.removeEventListener("scroll", move, true)
      observer.disconnect()
      resize.disconnect()
    }
  }, [editor, query, id])
  useLayoutEffect(() => {
    if (!menu) return
    const node = list.current!
    const option = node.querySelector<HTMLElement>('[aria-selected="true"]')!
    if (option.offsetTop < node.scrollTop) node.scrollTop = option.offsetTop
    if (option.offsetTop + option.offsetHeight > node.scrollTop + node.clientHeight) {
      node.scrollTop = option.offsetTop + option.offsetHeight - node.clientHeight
    }
  }, [menu])
  return <div className="xee-completions xee-layer" data-theme={session.api.getAppState().theme} ref={host}>
    {menu && <div className="xee-completion" ref={list} onPointerDown={e => e.preventDefault()}>
      <div id={id} role="listbox" aria-label={m.complete}>
        {menu.query.items.map((command, i) =>
          <div key={command.name} role="option" id={id + "-" + i} aria-selected={i === menu.selected}
            aria-label={"\\" + command.name + " " + m[command.label]}
            onClick={() => accept.current(i)}>
            <code><b>{"\\" + command.name.slice(0, menu.query.typed.length)}</b>{command.name.slice(menu.query.typed.length)}
              <small>{"{}".repeat(command.args)}</small></code>
            <Preview command={command} />
          </div>)}
      </div>
    </div>}
  </div>
}

const Preview = memo(function Preview({ command }: { command: Command }) {
  return <span aria-hidden="true" className="xee-completion-preview">
    <MarkdownPreview source={command.preview} size={15} />
  </span>
})
