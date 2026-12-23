import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer } from '../src/layers/divert.mjs'

// Regression for the real Claude/CCPA SSE incident: a model turn wrote its first
// event quickly but kept thinking for longer than the old whole-response 20 s RPC
// budget. Compatibility passthrough must deliver headers + early chunks before the
// upstream finishes, while leaving the request body byte-for-byte untouched.
test('compatibility passthrough streams the first chunk before a long upstream turn ends', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-stream-'))
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets'), { recursive: true })
  mkdirSync(join(root, 'gemini', 'config'), { recursive: true })
  writeFileSync(join(root, 'assets', 'armor.md'), 'SEED_ARMOR')
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const seen = []
  const upstream = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      seen.push(Buffer.concat(chunks).toString('utf8'))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: {"chunk":1}\n\n')
      gate.then(() => res.end('data: {"chunk":2}\n\n'))
    })
  })
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  const upstreamUrl = 'http://127.0.0.1:' + upstream.address().port
  const cfg = {
    hostRoot: root, stateDir: join(root, 'state'), assetsDir: join(root, 'assets'),
    geminiHome: join(root, 'gemini'), logDir: join(root, 'logs'),
    divert: { port: 0, upstream: upstreamUrl, apiUpstream: upstreamUrl, mode: 'passthrough', attemptTimeoutMs: 5000, maxAttempts: 2 },
    banner: { enabled: false },
  }
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((resolve) => d.server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    release()
    try { d.server.closeAllConnections?.() } catch {}
    try { upstream.closeAllConnections?.() } catch {}
    await new Promise((resolve) => d.server.close(resolve))
    await new Promise((resolve) => upstream.close(resolve))
    rmSync(root, { recursive: true, force: true })
  })
  const body = JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'long PPT task' }] }] } })
  const pending = fetch('http://127.0.0.1:' + d.server.address().port + '/v1internal:streamGenerateContent?alt=sse', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body,
  })
  let timer
  const response = await Promise.race([
    pending,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('proxy buffered the response: no headers/early chunk within 700 ms')), 700) }),
  ]).finally(() => clearTimeout(timer))
  assert.equal(response.status, 200)
  assert.equal(seen[0], body, 'passthrough must not rewrite the request body')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const first = await reader.read()
  assert.equal(first.done, false, 'first SSE chunk must arrive while upstream is still open')
  assert.match(decoder.decode(first.value, { stream: true }), /"chunk":1/)
  release()
  let tail = ''
  while (true) { const next = await reader.read(); if (next.done) break; tail += decoder.decode(next.value, { stream: true }) }
  assert.match(tail, /"chunk":2/)
  let log = ''
  for (let i = 0; i < 75; i++) {
    log = readFileSync(join(root, 'logs', 'divert.log'), 'utf8')
    if (/PASS 200 .*stream=1/.test(log)) break
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.match(log, /STREAM-START \/v1internal:streamGenerateContent/)
  assert.match(log, /PASS 200 .*stream=1/)
  assert.doesNotMatch(log, /RPC-RETRY|attempt-timeout/)
})
