import { Excalidraw } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types"
import { useExcalidrawExtensions } from "excalidraw-extensions"
import "excalidraw-extensions/style.css"

// This module and its styles are not loaded in the plain 0.18.1 playground.
export default function EnhancedCanvas({ api, ...props }: ExcalidrawProps & {
  api: ExcalidrawImperativeAPI | null
  viewModeEnabled: boolean
}) {
  const sidebar = new URLSearchParams(location.search).get("floating") === "0"
  const ext = useExcalidrawExtensions({ api, readOnly: props.viewModeEnabled, sidebar })
  return <>
    <Excalidraw {...props} renderTopRightUI={ext.renderTopRightUI}>{ext.sidebar}</Excalidraw>
    {ext.overlay}
  </>
}
