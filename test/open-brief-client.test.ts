import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

// @ts-expect-error plain JS module
import { openBrief } from '../web/actions.js'

const g = globalThis as Record<string, unknown>
const saved = { fetch: g.fetch, document: g.document }

afterEach(() => {
  g.fetch = saved.fetch
  g.document = saved.document
})

const stub = (status: number, body: unknown = {}) => {
  const calls: unknown[][] = []
  g.document = { querySelector: () => ({ content: 'tok' }) }
  g.fetch = async (...args: unknown[]) => {
    calls.push(args)
    return { ok: status >= 200 && status < 300, status, json: async () => body }
  }
  return calls
}

test('ok returns null and posts with the token', async () => {
  const calls = stub(200)
  assert.equal(await openBrief('f 1'), null)
  assert.equal(calls[0][0], '/api/fleets/f%201/brief/open')
})

test('500 returns the server message', async () => {
  stub(500, { message: 'crew-open was not found on PATH.' })
  assert.equal(await openBrief('f1'), 'crew-open was not found on PATH.')
})

test('409 returns the fixed text', async () => {
  stub(409)
  assert.equal(await openBrief('f1'), 'The brief is missing or unreadable.')
})

test('403 returns the restart text', async () => {
  stub(403)
  const text = await openBrief('f1')
  assert.match(String(text), /restart/i)
})
