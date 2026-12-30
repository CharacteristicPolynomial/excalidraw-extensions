import { defineExtension } from "../core/extensions"
import { createRadar, pickRadar, recognizeRadar } from "./elements"
import { defaultConfig } from "./model"
import { RadarEditor } from "./RadarEditor"

export const radar = defineExtension({
  title: "radar",
  icon: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 2 21 7v10l-9 5-9-5V7z" />
    <path d="m12 6 5 3-2 5-3 4-5-3 2-5z" />
  </svg>,
  create(center, _state, groupId, messages, size) {
    const config = defaultConfig(messages)
    return createRadar(config, center, { x: size.width / 2, y: size.height / 2 }, groupId)
  },
  recognize: recognizeRadar,
  pick: pickRadar,
  Editor: RadarEditor,
})
