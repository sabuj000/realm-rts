/**
 * The save service on this computer, for trying the game without Vercel:
 * `npm run saves:dev` serves it on http://localhost:8787 with saves kept in
 * memory (gone when it stops). Start the game with
 * `VITE_SAVE_SERVICE_URL=http://localhost:8787` to use it.
 */
import { createServer } from 'node:http'
import { handle, type SaveStore } from './api/saves.ts'

const PORT = 8787
const data = new Map<string, string>()
const store: SaveStore = {
  get: async (k) => data.get(k) ?? null,
  set: async (k, v) => void data.set(k, v),
  del: async (k) => void data.delete(k),
  incr: async (k) => {
    const n = Number(data.get(k) ?? 0) + 1
    data.set(k, String(n))
    return n
  },
}

createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const body = ['GET', 'OPTIONS', 'DELETE'].includes(req.method ?? '') ? undefined : Buffer.concat(chunks)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress ?? 'local')
  const response = await handle(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers, body }), store, Date.now())
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(PORT, () => console.log(`Save service on http://localhost:${PORT} (saves kept in memory)`))
