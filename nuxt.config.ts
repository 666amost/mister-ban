import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const appManifestAliasPath = (() => {
  const nuxtGenerated = fileURLToPath(new URL('./.nuxt/manifest/meta/dev.json', import.meta.url))
  if (existsSync(nuxtGenerated)) return nuxtGenerated
  return fileURLToPath(new URL('./app-manifest.dev.json', import.meta.url))
})()

const assetDirectoryPlugin: Plugin = {
  name: 'asset-directory-no-content',
  apply: 'serve',
  configureServer(server) {
    const directory = server.config.base.replace(/\/+$/, '')
    server.middlewares.use((request, response, next) => {
      const pathname = request.url?.split('?', 1)[0]
      if (pathname !== directory && pathname !== `${directory}/`) {
        next()
        return
      }
      response.statusCode = 204
      response.setHeader('cache-control', 'no-store')
      response.end()
    })
  },
}

// Nuxt 4.7 still sets css.devSourcemap for both Vite builds.
// Remove this compatibility plugin once Nuxt uses dev.sourcemap.css itself.
const cssSourcemapCompatibilityPlugin: Plugin = {
  name: 'nuxt-css-sourcemap-compatibility',
  config(config) {
    const css = config.css
    if (css?.devSourcemap === undefined) return

    config.dev ??= {}
    if (typeof config.dev.sourcemap !== 'boolean') {
      config.dev.sourcemap = {
        ...config.dev.sourcemap,
        css: config.dev.sourcemap?.css ?? css.devSourcemap,
      }
    }
    delete css.devSourcemap
  },
}

export default defineNuxtConfig({
  compatibilityDate: '2026-01-31',
  ssr: true,
  devtools: { enabled: true },
  devServer: { host: 'localhost', port: 3000 },
  typescript: { strict: true },
  css: ["~/assets/css/theme.css", "~/assets/css/public.css"],
  
  app: {
    head: {
      htmlAttrs: { lang: 'id' },
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48 64x64 128x128 256x256' },
        { rel: 'icon', type: 'image/png', href: '/favicon-48.png', sizes: '48x48' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
      ],
    },
    pageTransition: { name: 'page', mode: 'in-out' },
    layoutTransition: { name: 'layout', mode: 'in-out' },
  },

  experimental: {
    payloadExtraction: false,
    renderJsonPayloads: true,
    viewTransition: true,
  },

  nitro: {
    preset: 'vercel',
    minify: true,
    compressPublicAssets: {
      gzip: true,
      brotli: true,
    },
  },

  vite:
    process.env.NODE_ENV !== "production"
      ? {
          plugins: [cssSourcemapCompatibilityPlugin, assetDirectoryPlugin],
          resolve: {
            alias: {
              '#app-manifest': appManifestAliasPath,
            },
          },
        }
      : {
          plugins: [cssSourcemapCompatibilityPlugin],
          build: {
            cssCodeSplit: true,
            minify: 'oxc',
            rolldownOptions: {
              checks: {
                bundlerTimings: false,
              },
              output: {
                codeSplitting: {
                  groups: [{
                    name: 'vendor',
                    test: /[\\/]node_modules[\\/](?:vue|@vue[\\/](?:runtime-dom|runtime-core|reactivity|shared))[\\/]/,
                  }],
                },
              },
            },
          },
          resolve: {
            alias: {
              '#app-manifest': appManifestAliasPath,
            },
          },
        },
  
  runtimeConfig: {
    databaseUrl: "",
    public: {
      siteUrl: "https://www.misterban.com",
      siteIndexable: process.env.VERCEL_ENV !== "preview",
    },
  },
});
