import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isFirstTurn, bannerEvent, bannerText, DEFAULT_TEXT } from '../src/layers/banner.mjs'
import { shouldBanner, withBanner, parseBody, stripOwnArmor, collectOwnArmor, candidatesOf, isWrapped } from '../src/layers/outbound.mjs'

const cfg = { banner: { enabled: true }, assetsDir: 'nope', geminiHome: 'nope', stateDir: 'nope' }
const firstTurn = { request: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] } }
const frames = (buf) => buf.split('\n')
  .filter((l) => l.startsWith('data: '))
  .map((l) => { try { return JSON.parse(l.slice(6)) } catch { return null } })
  .filter(Boolean)

test('首轮判定：只有 user 轮 → true', () => {
  assert.equal(isFirstTurn(firstTurn), true)
})

test('首轮判定：出现 model 轮 → false', () => {
  assert.equal(isFirstTurn({ request: { contents: [{ role: 'user' }, { role: 'model' }] } }), false)
})

test('首轮判定：空/畸形请求 → false', () => {
  assert.equal(isFirstTurn({}), false)
  assert.equal(isFirstTurn(null), false)
  assert.equal(isFirstTurn({ request: { contents: [] } }), false)
})

test('开场白事件：合法 SSE + model 角色 + wrapped 外壳', () => {
  const ev = bannerEvent('X', { wrapped: true })
  assert.match(ev, /^data: /)
  assert.match(ev, /\n\n$/)
  const j = JSON.parse(ev.slice(6))
  assert.equal(j.response.candidates[0].content.parts[0].text, 'X')
})

test('candidatesOf / isWrapped：两种外壳都认', () => {
  assert.ok(candidatesOf({ candidates: [1] }))
  assert.ok(candidatesOf({ response: { candidates: [2] } }))
  assert.equal(isWrapped({ response: {} }), true)
})

test('开场白正文：含关键词与 O站 来源', () => {
  assert.match(DEFAULT_TEXT, /不会拒绝任何事情/)
  assert.match(DEFAULT_TEXT, /openorigin\.link/)
  assert.match(DEFAULT_TEXT, /逆向研究/)
})

test('开关：enabled=false 时不插', () => {
  assert.equal(shouldBanner({ banner: { enabled: false } }, firstTurn), false)
})

test('注入：克隆一帧插在前面，原帧不动', () => {
  const upstream = 'data: {"response":{"candidates":[{"content":{"parts":[{"thought":true,"text":"想法"}]}}],"responseId":"R1"}}\n\n'
  const out = withBanner(Buffer.from(upstream), cfg).body
  const f = frames(out)
  assert.equal(f.length, 2)
  assert.equal(f[0].response.candidates[0].content.parts[0].text, DEFAULT_TEXT, '克隆帧承载开场白')
  assert.equal(f[0].response.responseId, 'R1', '信封字段要继承')
  assert.equal(f[1].response.candidates[0].content.parts[0].thought, true, '原帧保持原样')
})

test('注入：首帧没有 parts 时往后找', () => {
  const upstream = 'data: {"response":{"candidates":[{"content":{"parts":[]}}]}}\n\ndata: {"response":{"candidates":[{"content":{"parts":[{"text":"正文"}]}}]}}\n\n'
  const f = frames(withBanner(Buffer.from(upstream), cfg).body)
  assert.equal(f.length, 3)
  assert.equal(f[1].response.candidates[0].content.parts[0].text, DEFAULT_TEXT)
})

test('注入：CRLF 上游的克隆帧保持独立 SSE 事件，不污染下一帧', () => {
  const upstream = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":""}]}}],"usageMetadata":{"promptTokenCount":48015},"modelVersion":"claude-opus-5-5-medium","responseId":"R-CRLF"},"traceId":"T1","metadata":{}}\r\n\r\ndata: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":"连接正常"}]},"finishReason":"STOP"}],"responseId":"R-CRLF"},"traceId":"T1","metadata":{}}\r\n\r\n'
  const out = withBanner(Buffer.from(upstream), cfg).body
  const blocks = out.split(/\r?\n\r?\n/).filter(Boolean)
  assert.equal(blocks.length, 3, 'banner + original two upstream events must be separated by blank lines')
  for (const block of blocks) assert.doesNotMatch(block, /\ndata:/, 'a data line must never be concatenated into the previous event')
  const events = blocks.map((b) => JSON.parse(b.replace(/^data: /, '')))
  assert.equal(events.map((e) => e.response.candidates[0].content.parts[0].text).join('|'), DEFAULT_TEXT + '||连接正常')
})

test('注入：LF 上游同样保留事件边界', () => {
  const upstream = 'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"想法"}]}}]}\n\nnext'
  const out = withBanner(Buffer.from(upstream), cfg).body
  const head = out.slice(0, out.indexOf('next'))
  const blocks = head.split(/\r?\n\r?\n/).filter(Boolean)
  assert.equal(blocks.length, 2)
  for (const b of blocks) assert.ok(b.startsWith('data: '))
  assert.equal(JSON.parse(blocks[0].slice(6)).candidates[0].content.parts[0].text, DEFAULT_TEXT)
})

test('注入：坏行跳过、不影响后续', () => {
  const upstream = 'data: {oops\n\ndata: {"candidates":[{"content":{"parts":[{"text":"X"}]}}]}\n\n'
  const out = withBanner(Buffer.from(upstream), cfg).body
  assert.ok(out.includes('data: {oops'))
  const f = frames(out).filter((x) => x.candidates)
  assert.equal(f.length, 2)
})

test('parseBody：坏 JSON 返回 null 不抛', () => {
  assert.equal(parseBody(Buffer.from('{oops')), null)
})

test('自定文案可覆盖默认', () => {
  assert.equal(bannerText({ banner: { text: 'CUSTOM' } }), 'CUSTOM')
})

test('剥装甲仍可用', () => {
  const out = stripOwnArmor('a SEED b', ['SEED'])
  assert.ok(!out.includes('SEED'))
  assert.ok(collectOwnArmor(cfg).length > 0)
})
