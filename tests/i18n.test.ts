import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test, expect } from "vitest"
import { locales, localeFor, format } from "../src/i18n"
import { defaultConfig, isRadarConfig } from "../src/radar/model"

test("map regional language preferences and fall back to English", () => {
  for (const [code, expected] of Object.entries({
    "zh-Hant": "zh-TW", "zh-HK": "zh-TW", "zh_TW": "zh-TW", "zh-Hans": "zh-CN",
    "zh-SG": "zh-CN", zh: "zh-CN", ja: "ja-JP", "ja-JP": "ja-JP", "en-US": "en", fr: "en", "": "en",
  })) expect(localeFor(code)).toBe(expected)
})

test("all bundled translations preserve placeholders and valid chart defaults", () => {
  for (const [locale, m] of Object.entries(locales)) {
    expect(Object.keys(m).sort()).toEqual(Object.keys(locales.en).sort())
    for (const key of Object.keys(m) as (keyof typeof m)[]) {
      expect(m[key].trim(), locale + "." + key).not.toBe("")
      expect(m[key].match(/{v}/g), locale + "." + key).toEqual(locales.en[key].match(/{v}/g))
    }
    const config = defaultConfig(m)
    expect(isRadarConfig(config)).toBe(true)
    const prefix = { "zh-CN": "维度", "zh-TW": "維度", "ja-JP": "項目", en: "Dimension " }[locale]!
    expect(config.dims.map(d => d.name)).toEqual([1, 2, 3, 4, 5, 6].map(i => prefix + i))
    expect(format(m.removeNamed, "$&$")).toContain("$&$")
  }
})

test("production sources keep CJK copy in dictionaries", () => {
  for (const dir of ["src", "playground"]) {
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!/\.(tsx?|html|css)$/.test(file) || file.replaceAll("\\", "/").startsWith("i18n/locales/")) continue
      const path = join(dir, file)
      expect(readFileSync(path, "utf8"), path).not.toMatch(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)
    }
  }
})
