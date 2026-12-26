import { resolve } from "node:path"
import { cpSync } from "node:fs"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

const local = { host: "127.0.0.1", port: 5177, strictPort: false, proxy: {} }
cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", ".local/public/fonts", { recursive: true })

export default defineConfig({
  root: "playground",
  publicDir: resolve(".local/public"),
  server: local,
  preview: local,
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^excalidraw-extensions$/, replacement: resolve("src/index.tsx") },
      { find: /^excalidraw-extensions\/style\.css$/, replacement: resolve("src/style.css") },
    ],
  },
  build: { outDir: "../playground-dist", emptyOutDir: true },
})
