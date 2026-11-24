import assert from 'node:assert/strict'
import { test } from 'node:test'

// @ts-expect-error plain JS module
import { laneHeadHtml } from '../web/sea.js'

const ship = { ship: 'A-1', needsCaptain: false }
const base = {
  metrics: { compact: false },
  size: { w: 900 },
  lane: { y: 10 },
  left: 100,
  right: 700,
  band: 0,
  alphaStyle: 'opacity:1.00;',
  waiting: 0,
}
const fleet = (brief?: unknown) => ({ id: 'f1', name: 'Docs', color: '#4488cc', ships: [ship], brief })
const brief = { status: 'ok', legs: [{ id: 'l1', name: 'Harbour check', state: 'open' }] }

test('routed fleet lane head carries the route strip after the count', () => {
  const html = laneHeadHtml({ ...base, fleet: fleet(brief) })
  const count = html.indexOf('head-count')
  const route = html.indexOf('data-testid="route-strip"')
  assert.ok(route > count && count > 0)
  assert.match(html, /Harbour check/)
})

test('fleet without a route has no strip and keeps the old markup', () => {
  const html = laneHeadHtml({ ...base, fleet: fleet() })
  assert.ok(!html.includes('route-strip'))
  assert.ok(html.endsWith('</span></div>'))
  assert.match(html, /<span class="dim head-count">[^<]*<\/span><\/div>$/)
})

test('wide routed lane head marks the strip as its own second line', () => {
  const html = laneHeadHtml({ ...base, fleet: fleet(brief), waiting: 2 })
  assert.match(html, /class="lane-head routed"/)
  assert.ok(html.indexOf('class="needs"') < html.indexOf('route-strip'))
  assert.match(html, /<div class="head-line"><span class="head-name".*need you<\/span><\/div><span class="dim head-route"[^>]*>[^<]*<\/span><\/div>$/)
})

test('compact routed lane head is not marked routed', () => {
  const html = laneHeadHtml({ ...base, metrics: { compact: true }, fleet: fleet(brief) })
  assert.ok(!html.includes('routed'))
})

test('unrouted wide lane head markup has no routed marker', () => {
  assert.match(laneHeadHtml({ ...base, fleet: fleet() }), /^<div class="lane-head" /)
})

// @ts-expect-error plain JS module
import { fleetEntry, headFor, FLEET_HEAD, ROUTE_LINE, metricsFor } from '../web/layout.js'

test('only routed wide lanes get extra head room', () => {
  const wide = metricsFor({ w: 1400 })
  const compact = metricsFor({ w: 400 })
  assert.equal(headFor(wide, fleet()), FLEET_HEAD)
  assert.equal(headFor(wide, fleet(brief)), FLEET_HEAD + ROUTE_LINE)
  assert.equal(headFor(compact, fleet(brief)), compact.head)
})

test('fleetEntry names the fleet only at fleet level', () => {
  const fleets = [{ id: 'a', ships: [{ ship: 'x' }, { ship: 'y' }] }, { id: 'b', ships: [{ ship: 'z' }] }]
  assert.equal(fleetEntry({ level: 'fleet', cursor: 'y' }, fleets), 'a')
  assert.equal(fleetEntry({ level: 'fleet', cursor: 'z' }, fleets), 'b')
  assert.equal(fleetEntry({ level: 'armada', cursor: 'a' }, fleets), null)
  assert.equal(fleetEntry({ level: 'ship', cursor: 'x' }, fleets), null)
})
