import { copyFileSync, writeFileSync } from "node:fs"
import { defineConfig } from "vite"

export default defineConfig({
  build: {
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: () => "index.js" },
    rollupOptions: {
      external: /^(react|react-dom|@excalidraw\/excalidraw|@mathjax\/[^/]+)(\/|$)/,
    },
  },
  plugins: [{
    name: "extension-styles",
    writeBundle() {
      copyFileSync("src/style.css", "dist/style.css")
      writeFileSync("dist/style.d.ts", "export {}\n")
    },
  }],
})
