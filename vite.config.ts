import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadEnv, type HtmlTagDescriptor, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { APP_NAME, SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from './src/brand.ts'

const SERVER_MODULES = ['src/lib/pb.ts', 'src/storage/pocketbase.ts'].map((path) => resolve(import.meta.dirname, path))

// Files from this site only, and no way to send anything anywhere.
const PUBLIC_POLICY = [
  "default-src 'none'", "script-src 'self'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "font-src 'self'", "manifest-src 'self'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'",
].join('; ')

// Read by Cloudflare Workers and Pages. Search engines should only list the site's own address. The policy is in the page as well, for hosts that don't.
const PUBLIC_HEADERS = `/*
  Content-Security-Policy: ${PUBLIC_POLICY}; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000

/
  Cache-Control: no-cache

/assets/*
  Cache-Control: public, max-age=31536000, immutable

https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:subdomain.workers.dev/*
  X-Robots-Tag: noindex
`

// What search engines and link previews show.
const PUBLIC_TAGS: HtmlTagDescriptor[] = [
  { tag: 'link', attrs: { rel: 'canonical', href: SITE_URL } },
  ...[
    { name: 'description', content: SITE_DESCRIPTION },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: APP_NAME },
    { property: 'og:url', content: SITE_URL },
    { property: 'og:title', content: SITE_TITLE },
    { property: 'og:description', content: SITE_DESCRIPTION },
    { property: 'og:image', content: `${SITE_URL}og.png` },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: `${APP_NAME}. Will your money last as long as you do?` },
    { name: 'twitter:card', content: 'summary_large_image' },
  ].map((attrs) => ({ tag: 'meta', attrs })),
]

/** Files that only the public site has: the page for a wrong address, and what crawlers read. */
const SITE_FILES = resolve(import.meta.dirname, 'site')

/** The build for a public site: static files, no accounts, no database code. */
function publicBuild(): Plugin {
  return {
    name: 'public-build',
    enforce: 'pre',
    async resolveId(source, importer) {
      const found = await this.resolve(source, importer, { skipSelf: true })
      return found && SERVER_MODULES.includes(found.id) ? resolve(import.meta.dirname, 'src/storage/noAccounts.ts') : found
    },
    transformIndexHtml: (html) => ({
      html: html.replace(/<title>.*<\/title>/, `<title>${SITE_TITLE}</title>`),
      tags: [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: PUBLIC_POLICY }, injectTo: 'head-prepend' },
        ...PUBLIC_TAGS,
      ],
    }),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: PUBLIC_HEADERS })
      for (const fileName of readdirSync(SITE_FILES)) this.emitFile({ type: 'asset', fileName, source: readFileSync(resolve(SITE_FILES, fileName)) })
    },
    // Copied with the rest of public/, and nothing here uses it.
    writeBundle: ({ dir }) => rmSync(resolve(dir ?? '', 'sw.js'), { force: true }),
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Names the build in a problem report.
  process.env.VITE_BUILD ??= new Date().toISOString().slice(0, 16)
  const env = loadEnv(mode, process.cwd(), '')
  const pocketbaseTarget = env.VITE_POCKETBASE_URL || 'http://127.0.0.1:8095'

  return {
    plugins: [react(), ...(mode === 'public' ? [publicBuild()] : [])],
    // The polyfill would fetch, which the public policy forbids. Browsers that need it can't run the app anyway.
    build: {
      // The notices of the bundled packages, which their licenses ask to pass on.
      license: { fileName: 'licenses.md' },
      ...(mode === 'public' ? { outDir: 'dist-public', modulePreload: { polyfill: false } } : {}),
    },
    // Lets a test read the style sheets.
    test: { css: true },
    server: {
      proxy: {
        '/api': {
          target: pocketbaseTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
