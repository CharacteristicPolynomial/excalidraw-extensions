import { defineExtension } from "../core/extensions"
import { createRadar, DEFAULT_RADIUS, pickRadar, recognizeRadar } from "./elements"
import { DEFAULT_CONFIG } from "./model"
import { RadarEditor } from "./RadarEditor"

export const radar = defineExtension({
  title: "雷达图",
  icon: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 2 21 7v10l-9 5-9-5V7z" />
    <path d="m12 6 5 3-2 5-3 4-5-3 2-5z" />
  </svg>,
  create(center, _state, groupId) {
    const config = { ...DEFAULT_CONFIG, dims: DEFAULT_CONFIG.dims.map(dim => ({ ...dim })) }
    return createRadar(config, center, DEFAULT_RADIUS, groupId)
  },
  recognize: recognizeRadar,
  pick: pickRadar,
  Editor: RadarEditor,
})
