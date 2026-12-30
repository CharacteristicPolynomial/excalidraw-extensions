import { Footer, useDevice } from "@excalidraw/excalidraw"
import type { ReactNode } from "react"

// The public desktop footer starts just after undo/redo. Mobile Draw renders
// a bottom tool picker instead and has no Footer outlet.
export function ToolOptions({ label, children }: { label: string; children: ReactNode }) {
  const mobile = useDevice().editor.isMobile
  const options = <div className="xee-options" role="group" aria-label={label}>{children}</div>
  return mobile ? <div className="xee-options-mobile">{options}</div> : <Footer>{options}</Footer>
}
