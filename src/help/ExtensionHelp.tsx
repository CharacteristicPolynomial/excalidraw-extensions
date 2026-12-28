import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { layoutText, TextParts } from "../text"
import { symbols, topics } from "./commands"

function Book() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14" />
    <path d="M5 10h4m-2-2v4" />
  </svg>
}

const Preview = memo(function Preview({ source }: { source: string }) {
  const layout = useMemo(() => layoutText(source, true), [source])
  return <span className="xee-example" aria-hidden="true">
    {layout ? <TextParts layout={layout} /> : source}
  </span>
})

const entries = topics.flatMap((topic, section) =>
  topic.entries.map(([name, source]) => ({ name, source, section })))
const symbolEntries = symbols.map(name => ({ name: "符号", source: "$\\" + name + "$", section: topics.length }))
const all = [...entries, ...symbolEntries]
const sections = [...topics.map(t => t.title), "符号表"]

export function ExtensionHelp({ theme }: { theme: string }) {
  const [open, setOpen] = useState(false)
  return <div className="xee-layer xee-help" data-theme={theme} translate="no">
    <button type="button" title="扩展帮助" aria-label="扩展帮助" className="xee-help-trigger"
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Book /></button>
    {open && <HelpDialog close={() => setOpen(false)} />}
  </div>
}

function HelpDialog({ close }: { close(): void }) {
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
      setNotice("已复制")
    } catch {
      // On plain HTTP the clipboard API can be unavailable. Select the
      // literal example in the dialog so the user can use native copy.
      const text = button.querySelector("code")!
      const range = document.createRange()
      range.selectNodeContents(text)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      setNotice("自动复制失败，已选中原文")
    }
  }
  return <dialog ref={dialog} aria-label="扩展帮助" className="xee-help-dialog notranslate"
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
        <Book /><strong>扩展帮助</strong><span>文字与公式</span>
        <button type="button" aria-label="关闭扩展帮助" onClick={close}>×</button>
      </header>
      <div className="xee-guide-content">
        <nav aria-label="文字与公式章节">{sections.map((name, i) =>
          <button key={name} type="button" aria-pressed={!query && section === i}
            onClick={() => { select(i); setSearch("") }}>{name}</button>)}</nav>
        <div className="xee-guide-page">
          <input type="search" aria-label="搜索数学命令" placeholder="搜索命令或中文名称"
            value={search} onChange={e => setSearch(e.target.value)} />
          <div ref={list} className="xee-guide-list">
            {!query && topic && "intro" in topic && <p>{topic.intro}</p>}
            {!matches.length && <p>未找到示例</p>}
            {matches.slice(0, limit).map(({ name, source }) =>
              <button className="xee-guide-row" type="button" key={name + source}
                aria-label={"复制 " + source} onClick={e => copy(source, e.currentTarget)}>
                <span>{name !== "符号" && <small>{name}</small>}<code>{source}</code></span>
                <Preview source={source} />
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                  <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1" />
                </svg>
              </button>)}
            {matches.length > limit && <button className="xee-guide-more" type="button"
              onClick={() => setLimit(limit + 48)}>显示更多</button>}
          </div>
          <div role="status">{notice}</div>
        </div>
      </div>
      <small className="xee-repository">github.com/CharacteristicPolynomial/excalidraw-extensions</small>
    </div>
  </dialog>
}
