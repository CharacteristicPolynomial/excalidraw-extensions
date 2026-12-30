import { version } from "../../package.json"
import { useMessages } from "../i18n"
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { MarkdownPreview } from "../markdown/MarkdownPreview"
import { symbols, helpTopics } from "./commands"

function Book() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14" />
    <path d="M5 10h4m-2-2v4" />
  </svg>
}

const Preview = memo(function Preview({ source }: { source: string }) {
  return <span className="xee-example" aria-hidden="true">
    <MarkdownPreview source={source} size={18} />
  </span>
})

export function ExtensionHelp({ theme }: { theme: string }) {
  const m = useMessages()
  const [open, setOpen] = useState(false)
  return <div className="xee-layer xee-help" data-theme={theme} translate="no">
    <button type="button" title={m.help} aria-label={m.help} className="xee-help-trigger"
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Book /></button>
    {open && <HelpDialog close={() => setOpen(false)} />}
  </div>
}

function HelpDialog({ close }: { close(): void }) {
  const m = useMessages()
  const { topics, all, sections } = useMemo(() => {
    const topics = helpTopics(m)
    const entries = topics.flatMap((topic, section) =>
      topic.entries.map(([name, source]) => ({ name, source, section })))
    const symbolEntries = symbols.map(name => ({ name: m.symbol, source: "$\\" + name + "$", section: topics.length }))
    const all = [...entries, ...symbolEntries]
    const sections = [...topics.map(t => t.title), m.symbols]
    return { topics, all, sections }
  }, [m])
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [section, select] = useState(0)
  const [search, setSearch] = useState("")
  const [limit, setLimit] = useState(48)
  const [notice, setNotice] = useState("")
  const query = search.trim().toLowerCase()
  const matches = all.filter(row => query ? (row.name + row.source).toLowerCase().includes(query)
    : row.section === section)
  const topic = topics[section]
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    const blockZoom = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault() }
    node.addEventListener("wheel", blockZoom, { passive: false })
    return () => {
      node.removeEventListener("wheel", blockZoom)
      node.close()
    }
  }, [])
  useEffect(() => {
    list.current?.scrollTo(0, 0)
    setLimit(48)
  }, [query, section])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(""), 1800)
    return () => clearTimeout(timer)
  }, [notice])
  async function copy(source: string, button: HTMLButtonElement) {
    try {
      await navigator.clipboard.writeText(source)
      setNotice(m.copied)
    } catch {
      // On plain HTTP the clipboard API can be unavailable. Select the
      // literal example in the dialog so the user can use native copy.
      const text = button.querySelector("code")!
      const range = document.createRange()
      range.selectNodeContents(text)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      setNotice(m.failed)
    }
  }
  return <dialog ref={dialog} aria-label={m.help} className="xee-help-dialog notranslate"
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === "Escape" && !e.nativeEvent.isComposing) {
        e.preventDefault()
        close()
      }
    }} onKeyUp={e => e.stopPropagation()}
    onCancel={close} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="xee-guide">
      <header>
        <Book /><strong>{m.help}</strong>
        <button type="button" aria-label={m.closeHelp} onClick={close}>×</button>
      </header>
      <div className="xee-guide-content">
        <nav aria-label={m.sections}>{sections.map((name, i) =>
          <button key={name} type="button" aria-pressed={!query && section === i}
            onClick={() => { select(i); setSearch("") }}>{name}</button>)}</nav>
        <div className="xee-guide-page">
          <input type="search" aria-label={m.search} placeholder={m.query}
            value={search} onChange={e => setSearch(e.target.value)} />
          <div ref={list} className="xee-guide-list">
            {!query && topic && "intro" in topic && <p>{topic.intro}</p>}
            {!matches.length && <p>{m.noResults}</p>}
            {matches.slice(0, limit).map(({ name, source }) =>
              <button className="xee-guide-row" type="button" key={name + source}
                aria-label={m.copy + " " + source} onClick={e => copy(source, e.currentTarget)}>
                <span>{name !== m.symbol && <small>{name}</small>}<code>{source}</code></span>
                <Preview source={source} />
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                  <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1" />
                </svg>
              </button>)}
            {matches.length > limit && <button className="xee-guide-more" type="button"
              onClick={() => setLimit(limit + 48)}>{m.more}</button>}
          </div>
          <div role="status">{notice}</div>
        </div>
      </div>
      <footer className="xee-help-footer">
        <span>v{version}</span>
        <span className="xee-repository">github.com/CharacteristicPolynomial/excalidraw-extensions</span>
      </footer>
    </div>
  </dialog>
}
