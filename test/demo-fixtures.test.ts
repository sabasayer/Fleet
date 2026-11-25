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

test('demo has what the leg filter needs: a done leg with ships, an open leg with ships, a leg with no ships, an unrouted ship', () => {
  const { brief, ships } = fleet('shop')
  const count = (id: string) => ships.filter(s => s.routed && s.leg === id).length
  assert.ok(brief.legs.some(l => l.state === 'done' && count(l.id) > 0))
  assert.ok(brief.legs.some(l => l.state === 'open' && count(l.id) > 0))
  assert.ok(brief.legs.some(l => count(l.id) === 0))
  assert.ok(ships.some(s => !s.routed))
})

test('demo has an arrived fleet: a route whose legs are all done, with ships on it', () => {
  const arrived = state.fleets.filter(f => f.brief.status === 'ok' && f.brief.legs.length > 0 && f.brief.legs.every(l => l.state === 'done'))
  assert.ok(arrived.length >= 1)
  assert.ok(arrived.every(f => f.ships.length > 0))
})

test('every leg of every demo brief has a question and an exit', () => {
  for (const id of ['shop', 'gallery', 'kiosk']) {
    const { brief } = fleet(id)
    assert.ok(brief.legs.length > 0, id)
    for (const leg of brief.legs) {
      assert.ok(leg.question.trim(), `${id}/${leg.id} question`)
      assert.ok(leg.exit.trim(), `${id}/${leg.id} exit`)
    }
  }
})

// The routes view needs these on one routed demo fleet: counted by the same rule as the view (on the sea, active or docked).
const seaShips = (ships: typeof state.fleets[number]['ships']) => ships.filter(s => s.life.stage !== 'done')
const routed = state.fleets.filter(f => f.brief.status === 'ok' && f.brief.legs.length > 0)
const onLeg = (f: (typeof routed)[number], id: string) => seaShips(f.ships).filter(s => s.routed && s.leg === id)

test('demo has a leg whose ships need the captain', () => {
  assert.ok(routed.some(f => f.brief.legs.some(l => onLeg(f, l.id).some(s => s.needsCaptain))))
})

test('demo has a leg with both active and docked ships', () => {
  const active = (s: { life: { stage: string } }) => ['sailing', 'in_review'].includes(s.life.stage)
  assert.ok(routed.some(f => f.brief.legs.some(l => onLeg(f, l.id).some(active) && onLeg(f, l.id).some(s => !active(s)))))
})

test('demo has a routed fleet with an unrouted ship on the sea and a leg with no ships', () => {
  assert.ok(routed.some(f => seaShips(f.ships).some(s => !s.routed)))
  assert.ok(routed.some(f => f.brief.legs.some(l => onLeg(f, l.id).length === 0)))
})
