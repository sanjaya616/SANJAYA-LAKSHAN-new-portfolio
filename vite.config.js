import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'

export default defineConfig({
    root: 'sources',
    publicDir: '../static',
    build: {
        outDir: '../dist',
        emptyOutDir: true,
        sourcemap: false,
        target: 'esnext'
    },
    server: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true
    },
    plugins: [
        wasm()
    ]
})

