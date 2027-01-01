import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

/** Runs the server function beside the page on your own computer, as Vercel does online. */
function talk(mode: string): Plugin {
  const env = { ...loadEnv(mode, import.meta.dirname, ''), ...process.env }
  const run: Connect.NextHandleFunction = async (req, res, next) => {
    if (req.url !== '/api/talk' || req.method !== 'POST') return next()
    process.env.GROQ_API_KEY ??= env.GROQ_API_KEY ?? ''
    let body = ''
    for await (const part of req) body += part
    const { POST } = (await import('../api/talk.ts')) as { POST: (r: Request) => Promise<Response> }
    const out = await POST(new Request(`http://${req.headers.host}/api/talk`, { method: 'POST', body, headers: { host: req.headers.host ?? '', ...(req.headers.origin ? { origin: req.headers.origin } : {}) } }))
    res.writeHead(out.status, Object.fromEntries(out.headers)).end(await out.text())
  }
  return { name: 'talk', configureServer: (s) => void s.middlewares.use(run), configurePreviewServer: (s) => void s.middlewares.use(run) }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind(), talk(mode)],
  test: { testTimeout: 20000 },
  server: { fs: { allow: ['..'] } },
}))
