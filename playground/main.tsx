import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { Excalidraw } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { downloadScene, readScene, readSavedScene, saveScene } from "./scene"
import "./demo.css"
import sampleUrl from "../examples/radar.excalidraw?url"

const EnhancedCanvas = lazy(() => import("./EnhancedCanvas"))
const params = new URLSearchParams(location.search)
const plain = params.get("plain") === "1"

const icons = {
  本地保存: "M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v6h9V3M7 21v-8h10v8",
  重新打开: "M3 11V6a2 2 0 0 1 2-2h4l3 3h6a2 2 0 0 1 2 2v2M3 11h19l-3 9H3z",
  导入: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  导出: "M12 15V3M7 8l5-5 5 5M4 15v5h16v-5",
  只读: "M2 12c5-10 15-10 20 0-5 10-15 10-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  退出只读: "M4 15 16 3l5 5-12 12-6 1zM13 6l5 5",
}

function Tool({ name, title, onClick }: {
  name: keyof typeof icons
  title?: string
  onClick: () => void
}) {
  return <button type="button" aria-label={name} title={title ?? name}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d={icons[name]} /></svg>
    <span>{name}</span>
  </button>
}

function Demo({ initialData, warning }: { initialData: ExcalidrawInitialDataState | null; warning?: string }) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [readOnly, setReadOnly] = useState(false)
  const [scene, setScene] = useState({ id: 0, data: initialData })
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState(warning)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!api || !scene.data) return
    // Wait for the native initial scroll and first populated layout. Cancel
    // the scheduled fit as well as the listener when the document changes.
    let frame = 0
    const scheduleFit = () => {
      const state = api.getAppState()
      if (state.isLoading || !state.width || !state.height || !api.getSceneElements().length) return
      unsubscribe()
      frame = requestAnimationFrame(() => {
        const { width, height } = api.getAppState()
        if (width < 950 || height < 690) {
          const clearance = width < 520 ? 280 : 205
          const maxZoom = Math.max(0.3, Math.min(1, (height - clearance) / 465))
          api.scrollToContent(undefined, { fitToContent: true, animate: false, maxZoom })
        }
      })
    }
    const unsubscribe = api.onChange(scheduleFit)
    scheduleFit()
    return () => {
      unsubscribe()
      cancelAnimationFrame(frame)
    }
  }, [api, scene.data])

  useEffect(() => {
    if (import.meta.env.DEV && params.get("e2e") === "1" && api) {
      const target = window as Window & { __draw?: ExcalidrawImperativeAPI }
      target.__draw = api
      return () => { delete target.__draw }
    }
  }, [api])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(undefined), 2400)
    return () => window.clearTimeout(timer)
  }, [notice])

  function save() {
    if (!api) return
    try {
      saveScene(api)
      setNotice("已保存到本机，刷新后可恢复")
    } catch {
      setNotice("本地存储不可用或空间不足，请导出图纸")
    }
  }

  async function open(file?: File) {
    setLoading(true)
    try {
      const data = file ? await readScene(file) : await readSavedScene()
      if (!data) {
        setNotice("还没有本地保存的图纸")
        return
      }
      // Mount a fresh document so files, undo history and subscriptions never cross scenes.
      setApi(null)
      setScene(prev => ({ id: prev.id + 1, data }))
      setNotice(file ? "已导入图纸" : "已打开本地保存的图纸")
    } catch {
      setNotice(file ? "导入失败，请选择有效的 .excalidraw 文件" : "无法打开本地图纸")
    } finally {
      setLoading(false)
    }
  }

  const canvas = {
    excalidrawAPI: setApi,
    viewModeEnabled: readOnly,
    initialData: scene.data,
    langCode: "zh-CN",
  }

  return <main className="demo">
    <Suspense fallback={null}>
      {plain
        ? <Excalidraw key={scene.id} {...canvas} />
        : <EnhancedCanvas key={scene.id} api={api} {...canvas} />}
    </Suspense>
    <fieldset className="demo-tools" disabled={!api || loading} aria-label="演示图纸">
      <output className="demo-notice">{notice}</output>
      <Tool name="本地保存" title="保存到此浏览器，覆盖上一次本地保存" onClick={save} />
      <Tool name="重新打开" title="用上一次本地保存替换当前画布" onClick={() => open()} />
      <i aria-hidden="true" />
      <Tool name="导入" title="打开 .excalidraw 文件，替换当前画布" onClick={() => fileInput.current?.click()} />
      <input hidden ref={fileInput} type="file" accept=".excalidraw,application/vnd.excalidraw+json"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ""
          if (file) void open(file)
        }} />
      <Tool name="导出" title="下载 .excalidraw 文件" onClick={() => api && downloadScene(api)} />
      <i aria-hidden="true" />
      <Tool name={readOnly ? "退出只读" : "只读"} onClick={() => setReadOnly(!readOnly)} />
    </fieldset>
  </main>
}

async function start() {
  let initialData = null
  let warning
  try {
    initialData = await readSavedScene()
    if (!initialData && params.get("sample") === "1") {
      const response = await fetch(sampleUrl)
      if (!response.ok) throw new Error("Sample unavailable")
      initialData = await readScene(await response.blob())
    }
  } catch {
    warning = "本地图纸读取失败，已打开空白画布"
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode><Demo initialData={initialData} warning={warning} /></StrictMode>,
  )
}

void start()
