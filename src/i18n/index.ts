import { createContext, useContext } from "react"
import { en, type Messages } from "./locales/en"
import zhCN from "./locales/zh-CN"
import zhTW from "./locales/zh-TW"
import jaJP from "./locales/ja-JP"

export const locales = { en, "zh-CN": zhCN, "zh-TW": zhTW, "ja-JP": jaJP }
export type Locale = keyof typeof locales

export function localeFor(code: string): Locale {
  const [language, ...parts] = code.toLowerCase().split(/[-_]/)
  if (language === "ja") return "ja-JP"
  if (language === "zh") {
    if (parts.includes("hans")) return "zh-CN"
    return parts.some(part => ["hant", "tw", "hk", "mo"].includes(part)) ? "zh-TW" : "zh-CN"
  }
  return "en"
}

export const MessagesContext = createContext<Messages>(en)
export const useMessages = () => useContext(MessagesContext)

export function format(message: string, value: string | number) {
  return message.replace("{v}", () => String(value))
}
