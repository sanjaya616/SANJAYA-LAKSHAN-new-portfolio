import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'
import restart from 'vite-plugin-restart'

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
        wasm(),
        restart({ restart: [ '../static/**' ] })
    ]
})
