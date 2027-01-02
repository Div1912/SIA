// Says whether the language model answers with your key. It never prints the key.
// Run from the repo: node scripts/check-key.mjs
import { existsSync, readFileSync } from 'node:fs'
const file = new URL('../app/.env.local', import.meta.url)
const line = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith('GROQ_API_KEY=')) : null
const key = (process.env.GROQ_API_KEY ?? line?.split('=').slice(1).join('=') ?? '').trim().replace(/^["']|["']$/g, '')
if (!key) {
  console.log('No key yet. Make a file app/.env.local with one line: GROQ_API_KEY= and your key after it.')
  process.exit(1)
}
const url = process.env.MODEL_URL ?? 'https://api.groq.com/openai/v1/chat/completions'
let bad = 0
for (const model of ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']) {
  const from = Date.now()
  const res = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, max_completion_tokens: 200, reasoning_effort: 'low', response_format: { type: 'json_object' }, messages: [{ role: 'user', content: 'Answer with this JSON object: {"ready": true}' }] }) }).catch(() => null)
  const why = !res ? 'could not be reached' : res.ok ? null : res.status === 401 ? 'did not accept the key' : res.status === 429 ? 'is over its free limit for now' : `answered with error ${res.status}`
  console.log(`${model}: ${why ?? `works, ${Date.now() - from} ms`}`)
  if (why) bad++
}
process.exit(bad ? 1 : 0)
