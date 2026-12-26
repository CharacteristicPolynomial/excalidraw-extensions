import { loadFromBlob, MIME_TYPES, serializeAsJSON } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

const localKey = "excalidraw-extensions.playground.scene"

function serialize(api: ExcalidrawImperativeAPI) {
  return serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local")
}

export function saveScene(api: ExcalidrawImperativeAPI) {
  localStorage.setItem(localKey, serialize(api))
}

export function downloadScene(api: ExcalidrawImperativeAPI) {
  const file = new Blob([serialize(api)], { type: MIME_TYPES.excalidraw })
  const link = document.createElement("a")
  link.href = URL.createObjectURL(file)
  link.download = "drawing.excalidraw"
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export async function readScene(blob: Blob) {
  const { elements, appState, files } = await loadFromBlob(blob, null, null)
  return { elements, appState, files, scrollToContent: true }
}

export async function readSavedScene() {
  const json = localStorage.getItem(localKey)
  return json ? readScene(new Blob([json], { type: MIME_TYPES.excalidraw })) : null
}
