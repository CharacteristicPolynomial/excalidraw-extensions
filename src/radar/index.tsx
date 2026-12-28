import { defineExtension } from "../core/extensions"
import { createRadar, recognizeRadar } from "./elements"
import { DEFAULT_CONFIG } from "./model"
import { RadarEditor } from "./RadarEditor"

export const radar = defineExtension({
  title: "雷达图",
  icon: <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M12 2 21 7v10l-9 5-9-5V7z" />
    <path d="m12 6 7 2-2 7-5 4-6-4 3-5z" fill="currentColor" fillOpacity=".18" />
  </svg>,
  create(center, state, groupId) {
    const available = state.height - (state.width < 520 ? 260 : 180)
    const screenRadius = Math.min(164, state.width * 0.27, Math.max(60, available / 2.9))
    const config = { ...DEFAULT_CONFIG, dims: DEFAULT_CONFIG.dims.map(dim => ({ ...dim })) }
    return createRadar(config, center, screenRadius / state.zoom.value, groupId)
  },
  recognize: recognizeRadar,
  Editor: RadarEditor,
})
