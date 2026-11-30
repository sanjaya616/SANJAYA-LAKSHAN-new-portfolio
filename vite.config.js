import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import restart from 'vite-plugin-restart'

function nodePolyfillsJsOnly() {
    return nodePolyfills().map((plugin) => {
        if (plugin.name === 'vite-plugin-node-polyfills:inject' && typeof plugin.transform === 'function') {
            const origTransform = plugin.transform
            return {
                ...plugin,
                transform(code, id, options) {
                    const cleanId = id.split('?')[0]
                    if (/\.(css|styl|stylus|scss|sass|less|html|json|svg|png|jpe?g|webp|ktx|glb|gltf|mp3|wav|woff2?|ttf|eot)$/.test(cleanId))
                        return null
                    return origTransform.call(this, code, id, options)
                }
            }
        }
        return plugin
    })
}

export default defineConfig({
    base: '/',
    root: 'sources/',
    publicDir: '../static/',
    envDir: '../',
    server: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true
    },
    preview: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true
    },
    build: {
        outDir: '../dist',
        emptyOutDir: true,
        sourcemap: false
    },
    plugins: [
        wasm(),
        nodePolyfillsJsOnly(),
        restart({ restart: [ '../static/**' ] })
    ]
})
