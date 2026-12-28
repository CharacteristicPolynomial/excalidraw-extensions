import { copyFileSync, writeFileSync } from "node:fs"
import { defineConfig } from "vite"

export default defineConfig({
  build: {
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: () => "index.js", cssFileName: "style" },
    rollupOptions: {
      external: /^(react|react-dom|@excalidraw\/excalidraw|@mathjax\/[^/]+)(\/|$)/,
    },
  },
  plugins: [{
    name: "extension-styles",
    writeBundle() {
      copyFileSync("src/formula/fonts/OFL.txt", "dist/CuteNote-OFL.txt")
      copyFileSync("node_modules/@manuel-rhdt/formel-wasm/LICENSE", "dist/Formel-LICENSE.txt")
      copyFileSync("node_modules/@manuel-rhdt/formel-wasm/THIRD_PARTY.md", "dist/Formel-THIRD_PARTY.md")
      writeFileSync("dist/style.d.ts", "export {}\n")
    },
  }],
})
