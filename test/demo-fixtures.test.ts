import assert from 'node:assert/strict'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { readState } from '../src/state.ts'

// Mirrors `npm run demo`: fixtures/demo-home is copied, then read with the demo env from the repo root.
const home = join(mkdtempSync(join(tmpdir(), 'fleet-demo-')), 'home')
cpSync('fixtures/demo-home', home, { recursive: true })
const state = readState({ CREW_BOARD_ROOT: 'fixtures/demo', CREW_FLEET_HOME: home })
const fleet = (id: string) => state.fleets.find(f => f.id === id)!

test('demo shop fleet has a readable route with one done, one current and more open legs', () => {
  const { brief } = fleet('shop')
  assert.equal(brief.status, 'ok')
  assert.ok(brief.legs.length >= 3)
  assert.ok(brief.legs.some(l => l.state === 'done'))
  assert.ok(brief.currentLeg)
  assert.ok(brief.legs.filter(l => l.state === 'open').length >= 2)
  assert.ok(brief.legs.every(l => l.name))
})

test('demo shop ships: some sit on a leg, some do not', () => {
  const { ships } = fleet('shop')
  assert.ok(ships.some(s => s.routed))
  assert.ok(ships.some(s => !s.routed))
})

test('demo gallery fleet has a draft brief', () => {
  const { brief } = fleet('gallery')
  assert.equal(brief.status, 'ok')
  assert.equal(brief.draft, true)
})

test('demo has a fleet without a brief', () => {
  assert.ok(state.fleets.some(f => f.id !== 'shop' && f.id !== 'gallery' && f.brief.status === 'none'))
})
