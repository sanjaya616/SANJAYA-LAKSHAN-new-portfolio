import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
    root: 'sources/',
    publicDir: '../static/',
    envDir: '../',
    base: './',
    server: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true
    },
    build: {
        outDir: '../dist',
        emptyOutDir: true,
        sourcemap: false,
        target: 'esnext'
    },
    plugins: [
        wasm(),
        nodePolyfills(),
        {
            name: 'skip-node-polyfills-on-styles',
            configResolved(config) {
                const injectPlugin = config.plugins.find(p => p.name === 'vite-plugin-node-polyfills:inject')
                if (injectPlugin && typeof injectPlugin.transform === 'function') {
                    const orig = injectPlugin.transform
                    const wrapped = function(code, id, options) {
                        if (/\.(css|styl|scss|less|sass)(\?|$)/.test(id)) return null
                        return orig.call(this, code, id, options)
                    }
                    if (orig.filter) {
                        wrapped.filter = {
                            ...orig.filter,
                            id: { exclude: /\.(css|styl|scss|less|sass)(\?|$)/ }
                        }
                    }
                    injectPlugin.transform = wrapped
                }
            }
        }
    ]
})
