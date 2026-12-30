import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { localeFor, locales, type Locale } from "../src/i18n"
import { Excalidraw, languages } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { downloadScene, readScene, readSavedScene, saveScene } from "./scene"
import "./demo.css"
import sampleUrl from "../examples/radar.excalidraw?url"

const EnhancedCanvas = lazy(() => import("./EnhancedCanvas"))
const params = new URLSearchParams(location.search)
const plain = params.get("plain") === "1"
const gallery = import.meta.env.MODE === "gallery"

const languageKey = "excalidraw-extensions.playground.language"
const choices = languages.filter(lang => Object.hasOwn(locales, lang.code))

function initialLanguage() {
  if (gallery) return localeFor(navigator.language)
  try {
    const saved = localStorage.getItem(languageKey)
    if (saved && Object.hasOwn(locales, saved)) return localeFor(saved)
  } catch { /* Storage is optional for local files. */ }
  return localeFor(navigator.language)
}

const icons = {
  save: "M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v6h9V3M7 21v-8h10v8",
  reopen: "M3 11V6a2 2 0 0 1 2-2h4l3 3h6a2 2 0 0 1 2 2v2M3 11h19l-3 9H3z",
  importFile: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  exportFile: "M12 15V3M7 8l5-5 5 5M4 15v5h16v-5",
  view: "M2 12c5-10 15-10 20 0-5 10-15 10-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  edit: "M4 15 16 3l5 5-12 12-6 1zM13 6l5 5",
}

function Tool({ name, m, title, onClick }: {
  m: typeof locales.en
  name: keyof typeof icons
  title?: string
  onClick: () => void
}) {
  return <button type="button" aria-label={m[name]} title={title}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d={icons[name]} /></svg>
    <span>{m[name]}</span>
  </button>
}

function useInitialFit(api: ExcalidrawImperativeAPI | null, data: ExcalidrawInitialDataState | null) {
  useEffect(() => {
    if (!api || !data) return
    // Wait for the native initial scroll and first populated layout. Cancel
    // the scheduled fit as well as the listener when the document changes.
    let frame = 0
    const scheduleFit = () => {
      const state = api.getAppState()
      if (state.isLoading || !state.width || !state.height || !api.getSceneElements().length) return
      unsubscribe()
      frame = requestAnimationFrame(() => {
        const { width, height } = api.getAppState()
        // Leave room for the native style controls when the sample is opened for editing.
        const fitEditor = gallery && width >= 1000 && width < 1550
        if (fitEditor || width < (gallery ? 1160 : 950) || height < 690) {
          const clearance = gallery ? 170 : width < 520 ? 280 : 205
          const room = fitEditor ? Math.max(.62, (width - 484) / 1080) : 1
          const maxZoom = Math.max(0.3, Math.min(1, room, (height - clearance) / 465))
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
  }, [api, data])
}

// The public gallery shows exactly the editor and the extension's own UI.
function Gallery({ initialData }: { initialData: ExcalidrawInitialDataState | null }) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [language] = useState(initialLanguage)
  useInitialFit(api, initialData)
  useEffect(() => { document.title = locales[language].pageTitle }, [language])
  const canvas = { excalidrawAPI: setApi, initialData, langCode: language }
  return <main className="demo">
    <Suspense fallback={null}>
      {plain ? <Excalidraw {...canvas} /> : <EnhancedCanvas api={api} {...canvas} />}
    </Suspense>
  </main>
}

function Demo({ initialData, warning }: { initialData: ExcalidrawInitialDataState | null; warning?: "startupError" }) {
  const [language, setLanguage] = useState(initialLanguage)
  const m = locales[language]
  useEffect(() => { document.title = m.pageTitle }, [m])
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [readOnly, setReadOnly] = useState(false)
  const [scene, setScene] = useState({ id: 0, data: initialData })
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState(warning && m[warning])
  const fileInput = useRef<HTMLInputElement>(null)
  useInitialFit(api, scene.data)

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
      setNotice(m.saved)
    } catch {
      setNotice(m.storageError)
    }
  }

  async function open(file?: File) {
    setLoading(true)
    try {
      const data = file ? await readScene(file) : await readSavedScene()
      if (!data) {
        setNotice(m.noSave)
        return
      }
      // Mount a fresh document so files, undo history and subscriptions never cross scenes.
      setApi(null)
      setScene(prev => ({ id: prev.id + 1, data }))
      setNotice(undefined)
    } catch {
      setNotice(m.loadError)
    } finally {
      setLoading(false)
    }
  }

  const canvas = {
    excalidrawAPI: setApi,
    viewModeEnabled: readOnly,
    initialData: scene.data,
    langCode: language,
  }

  return <main className="demo">
    <Suspense fallback={null}>
      {plain
        ? <Excalidraw key={scene.id} {...canvas} />
        : <EnhancedCanvas key={scene.id} api={api} {...canvas} />}
    </Suspense>
    <fieldset className="demo-tools" disabled={!api || loading} aria-label={m.documents}>
      <output className="demo-notice">{notice}</output>
      <Tool m={m} name="save" title={m.saveHint} onClick={save} />
      <Tool m={m} name="reopen" title={m.reopenHint} onClick={() => open()} />
      <i aria-hidden="true" />
      <Tool m={m} name="importFile" title={m.importHint} onClick={() => fileInput.current?.click()} />
      <input hidden ref={fileInput} type="file" accept=".excalidraw,application/vnd.excalidraw+json"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ""
          if (file) void open(file)
        }} />
      <Tool m={m} name="exportFile" onClick={() => api && downloadScene(api)} />
      <i aria-hidden="true" />
      <Tool m={m} name={readOnly ? "edit" : "view"} onClick={() => setReadOnly(!readOnly)} />
      <i aria-hidden="true" />
      <select aria-label={m.language} className="demo-language" value={language}
        onChange={event => {
          const next = event.target.value as Locale
          setLanguage(next)
          setNotice(undefined)
          try { localStorage.setItem(languageKey, next) } catch { /* Session only. */ }
        }}>
        {choices.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
      </select>
    </fieldset>
  </main>
}

async function start() {
  let initialData = null
  let warning: "startupError" | undefined
  try {
    const blank = gallery && params.get("blank") === "1"
    // Keep prior manual saves accessible. The gallery never writes browser storage
    // and can still open its example when storage is unavailable.
    if (!blank) initialData = gallery ? await readSavedScene().catch(() => null) : await readSavedScene()
    if (!initialData && params.get("sample") === "1") {
      const response = await fetch(sampleUrl)
      if (!response.ok) throw new Error("Sample unavailable")
      initialData = await readScene(await response.blob())
    } else if (gallery && !blank && !initialData) {
      // Bundle the gallery drawing with the demo. Never seed browser storage.
      const example = initialLanguage().startsWith("zh")
        ? await import("../examples/metrics.excalidraw?raw")
        : await import("../examples/metrics-en.excalidraw?raw")
      initialData = await readScene(new Blob([example.default], { type: "application/vnd.excalidraw+json" }))
    }
  } catch {
    warning = "startupError"
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {gallery ? <Gallery initialData={initialData} /> : <Demo initialData={initialData} warning={warning} />}
    </StrictMode>,
  )
}

void start()
