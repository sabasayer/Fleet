import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'

import { startServer, type Running } from '../src/server.ts'

const tmp = mkdtempSync(join(tmpdir(), 'fleet-brief-open-'))
const goodBrief = join(tmp, 'briefs', 'good.md')
const repo = join(tmp, 'repo')
const BRIEF = '---\nsummary: Move the kelp barge\ndestination: Far shore dock\nlegs:\n  - id: l1\n    name: Harbour check\n    state: open\n---\n'
let server: Running
let opened: string[] = []
let failWith: Error | null = null

before(async () => {
  mkdirSync(join(tmp, 'briefs'), { recursive: true })
  mkdirSync(repo, { recursive: true })
  writeFileSync(goodBrief, BRIEF)
  writeFileSync(join(tmp, 'briefs', 'broken.md'), 'not a brief')
  writeFileSync(join(repo, 'FLEET.md'), BRIEF)
  mkdirSync(join(tmp, 'home'), { recursive: true })
  writeFileSync(join(tmp, 'home', 'fleets.json'), JSON.stringify({
    good: { name: 'Good', brief: goodBrief },
    repoish: { name: 'Repoish', repos: [repo] },
    broken: { name: 'Broken', brief: join(tmp, 'briefs', 'broken.md') },
    missing: { name: 'Missing', brief: join(tmp, 'briefs', 'nope.md') },
  }))
  server = await startServer({
    port: 0,
    env: { CREW_BOARD_ROOT: join(tmp, 'crew'), CREW_FLEET_HOME: join(tmp, 'home') },
    crewOpen: async (path: string) => {
      opened.push(path)
      if (failWith) throw failWith
    },
  })
})
after(() => server.close())
beforeEach(() => {
  opened = []
  failWith = null
})

const post = (path: string, { token = server.token, body }: { token?: string | null; body?: string } = {}) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const headers: Record<string, string> = token ? { 'x-fleet-token': token } : {}
    const req = request({ host: '127.0.0.1', port: server.port, method: 'POST', path, headers }, res => {
      let text = ''
      res.on('data', c => (text += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text }))
    })
    req.on('error', reject)
    req.end(body)
  })

test('open brief needs the token', async () => {
  assert.equal((await post('/api/fleets/good/brief/open', { token: null })).status, 403)
  assert.equal((await post('/api/fleets/good/brief/open', { token: 'nope' })).status, 403)
  assert.deepEqual(opened, [])
})

test('open brief runs crew-open on the brief path the server resolved', async () => {
  const res = await post('/api/fleets/good/brief/open')
  assert.equal(res.status, 200)
  assert.deepEqual(opened, [goodBrief])
})

test('the path comes from the same resolver as readBrief: FLEET.md in the first repo', async () => {
  assert.equal((await post('/api/fleets/repoish/brief/open')).status, 200)
  assert.deepEqual(opened, [join(repo, 'FLEET.md')])
})

test('a path sent by the client is ignored', async () => {
  const res = await post('/api/fleets/good/brief/open', { body: JSON.stringify({ path: '/etc/passwd', file: '/etc/passwd' }) })
  assert.equal(res.status, 200)
  assert.deepEqual(opened, [goodBrief])
})

test('unknown fleet gets 404 and runs nothing', async () => {
  assert.equal((await post('/api/fleets/ghost/brief/open')).status, 404)
  assert.deepEqual(opened, [])
})

test('a fleet with no brief file, or an unreadable one, gets 409 and runs nothing', async () => {
  assert.equal((await post('/api/fleets/missing/brief/open')).status, 409)
  assert.equal((await post('/api/fleets/broken/brief/open')).status, 409)
  assert.deepEqual(opened, [])
})

test('crew-open failing gives 500 with status error and a message', async () => {
  failWith = new Error('crew-open: not found')
  const res = await post('/api/fleets/good/brief/open')
  assert.equal(res.status, 500)
  const body = JSON.parse(res.body)
  assert.equal(body.status, 'error')
  assert.equal(typeof body.message, 'string')
  assert.notEqual(body.message, '')
})
