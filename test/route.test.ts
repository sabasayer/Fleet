import assert from 'node:assert/strict'
import { test } from 'node:test'

import { routeStrip } from '../web/layout.js'

const leg = (id: string, name: string, state: string) => ({ id, name, state, question: '', exit: '' })
const ok = (legs: ReturnType<typeof leg>[]) => ({ status: 'ok', summary: '', destination: '', draft: false, legs, currentLeg: legs.find(l => l.state === 'open')?.id ?? null })

test('strip marks done legs, the first open leg as current, the rest open, and names the current leg', () => {
  const strip = routeStrip(ok([leg('a', 'Harbour check', 'done'), leg('b', 'Lighthouse', 'done'), leg('c', 'Open water', 'open'), leg('d', 'Far shore', 'open')]))
  assert.deepEqual(strip, { marks: '●●◉○', name: 'Open water' })
})

test('current is the first open leg even when a later leg is done', () => {
  const strip = routeStrip(ok([leg('a', 'First', 'open'), leg('b', 'Second', 'done'), leg('c', 'Third', 'open')]))
  assert.deepEqual(strip, { marks: '◉●○', name: 'First' })
})

test('strip says arrived when every leg is done', () => {
  assert.deepEqual(routeStrip(ok([leg('a', 'First', 'done'), leg('b', 'Second', 'done')])), { marks: '●●', name: 'arrived' })
})

test('no strip without a route: none, unreadable, or no legs', () => {
  const empty = { summary: '', destination: '', draft: false, legs: [], currentLeg: null }
  assert.equal(routeStrip({ ...empty, status: 'none' }), null)
  assert.equal(routeStrip({ ...empty, status: 'unreadable' }), null)
  assert.equal(routeStrip(ok([])), null)
  assert.equal(routeStrip(undefined), null)
})
