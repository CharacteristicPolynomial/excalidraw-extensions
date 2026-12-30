import { useEffect, useState } from "react"
import { renderMarkdown } from "./render"

// Reuse the exact file renderer for local help and completion examples.
export function MarkdownPreview({ source, size }: { source: string; size: number }) {
  const [src, setSrc] = useState("")
  useEffect(() => {
    let live = true
    renderMarkdown(source, { hand: true, fontSize: size, maxWidth: 0, color: "#1e1e1e" })
      .then(({ svg }) => { if (live) setSrc("data:image/svg+xml," + encodeURIComponent(svg)) })
      .catch(() => { if (live) setSrc("") })
    return () => { live = false }
  }, [source, size])
  return src ? <img className="xee-md-example" alt="" src={src} /> : null
}
