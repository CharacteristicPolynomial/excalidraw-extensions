import { useMessages } from "../i18n"

export function SourceCaption({ tool }: { tool: "radar" | "markdown" }) {
  const m = useMessages()
  return <span className="xee-source-caption" data-testid="source-caption" aria-hidden="true">{m[tool]}</span>
}
