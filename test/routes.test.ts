import assert from 'node:assert/strict'
import { test } from 'node:test'

import { activeLeg, legPanelHtml, legShips, pickLeg, shownSea } from '../web/legfilter.js'
import { KEEP_DAYS, seaFleets } from '../web/life.js'
// @ts-expect-error plain JS module, not written yet
import { crumbHint, enterRoutes, legPanelFor, nextView, readView, routesHtml, routesKey, routesModel, VIEW_KEY, writeView } from '../web/routes.js'
import * as routesModule from '../web/routes.js'

// routeFleets is read off the module namespace so a missing export fails only its own tests.
const routeFleets = (args: object) => (routesModule as unknown as { routeFleets: (a: object) => { id: string; ships: { ship: string }[] }[] }).routeFleets(args)

const DAY = 86400000
const now = Date.parse('2026-06-10T12:00:00Z')
const leg = (id: string, name: string, state: string) => ({ id, name, state, question: `Question ${id}?`, exit: `Exit ${id}` })
const brief = (legs: object[], extra = {}) => ({
  status: 'ok', summary: 'Move the kelp barge', destination: 'Far shore dock', draft: false, legs,
  currentLeg: (legs as { id: string; state: string }[]).find(l => l.state === 'open')?.id ?? null, ...extra,
})
const noBrief = (status: string) => ({ status, summary: '', destination: '', draft: false, legs: [], currentLeg: null })
const need = { kind: 'review', reason: 'Reviewers asked for you' }
const ship = (name: string, on: string | null, stage = 'sailing', extra: { needsCaptain?: object; endedAt?: number } = {}) => ({
  ship: name, title: `title ${name}`, created: '2026-01-01T00:00:00Z', mrs: [{ crew: [] }], needsCaptain: extra.needsCaptain ?? null, leg: on, routed: on !== null && on !== 'ghost',
  life: { stage, state: stage, paused: false, failed: false, endedAt: extra.endedAt ?? null, mrs: [], actions: [] },
})
const fleet = (id: string, b: object | undefined, ships: object[], color = '#c0ffee') => ({ id, name: `Fleet ${id}`, color, ships, admirals: [], ...(b ? { brief: b } : {}) })
const legs = [leg('l1', 'Harbour check', 'done'), leg('l2', 'Open water', 'open'), leg('l3', 'Far shore', 'open'), leg('l4', 'Empty cove', 'open')]
const mine = fleet('a', brief(legs), [
  ship('s1', 'l1', 'merged'),
  ship('s2', 'l2'),
  ship('s3', 'l2', 'sailing', { needsCaptain: need }),
  ship('s4', 'l2', 'in_review'),
  ship('s5', 'l2', 'testing'),
  ship('s6', 'l2', 'done', { needsCaptain: need }), // harbour: never counted
  ship('s7', 'l2', 'abandoned', { endedAt: now - (KEEP_DAYS + 2) * DAY }), // past the keep time: never counted
  ship('s8', 'l3', 'released', { needsCaptain: need }),
  ship('u1', null),
  ship('g1', 'ghost', 'merged', { needsCaptain: need }),
])
const bare = fleet('b', noBrief('none'), [ship('b1', null), ship('b2', null, 'merged', { needsCaptain: need }), ship('b3', null, 'done')])
const broken = fleet('c', noBrief('unreadable'), [ship('c1', null)])
const empty = fleet('e', brief([]), [ship('e1', null, 'testing')])
const arrived = fleet('z', brief([leg('d1', 'Dock', 'done'), leg('d2', 'Berth', 'done')]), [ship('z1', 'd1'), ship('z2', 'd2', 'merged')])
const quiet = fleet('q', brief([leg('q1', 'Only leg', 'open')]), [ship('q9', null)])
const all = [mine, bare, broken, empty, arrived, quiet]
const rowOf = (id: string, fleets = all) => routesModel({ fleets, state: {}, now }).find((r: { id: string }) => r.id === id)
const legOf = (fleetId: string, legId: string) => rowOf(fleetId).legs.find((l: { id: string }) => l.id === legId)
const html = (extra = {}) => routesHtml({ fleets: all, state: {}, now, sel: null, ...extra })
// Cells are flat <div>s without nested divs, so a lazy match up to the first </div> is the whole cell.
const cells = (h: string, id: string) => (h.match(new RegExp(`<div[^>]*data-testid="${id}"[^>]*>.*?</div>`, 'gs')) ?? [])
const cell = (h: string, leg: string) => cells(h, 'routes-leg').find(c => c.includes(`data-leg="${leg}"`)) ?? ''
const rowHtml = (h: string, fleetId: string) => h.split(/(?=<div[^>]*data-testid="routes-row")/).find(part => part.startsWith('<div') && part.slice(0, part.indexOf('>')).includes(`data-fleet="${fleetId}"`)) ?? ''
const text = (h: string) => h.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
const none = { text: '', chip: 'all', pick: null }

test('active is sailing or in review; docked is merged, released, testing or abandoned; harbour and old ships are left out', () => {
  assert.deepEqual([legOf('a', 'l2').active, legOf('a', 'l2').docked], [3, 1])
  assert.deepEqual([legOf('a', 'l1').active, legOf('a', 'l1').docked], [0, 1])
  assert.deepEqual([legOf('a', 'l3').active, legOf('a', 'l3').docked], [0, 1])
})

test('!N counts needsCaptain ships of any kind on that leg only, never harbour ones', () => {
  assert.equal(legOf('a', 'l2').needs, 1)
  assert.equal(legOf('a', 'l3').needs, 1)
  assert.equal(legOf('a', 'l1').needs, 0)
  const h = html()
  assert.match(text(cell(h, 'l2')), /!1/)
  assert.match(text(cell(h, 'l3')), /!1/)
  assert.doesNotMatch(text(cell(h, 'l1')), /!/)
})

test('there is one row per fleet, in armada order, with the fleet name in its colour', () => {
  assert.deepEqual(routesModel({ fleets: all, state: {}, now }).map((r: { id: string }) => r.id), ['a', 'b', 'c', 'e', 'z', 'q'])
  const h = html()
  assert.deepEqual([...h.matchAll(/data-testid="routes-row"[^>]*data-fleet="(\w)"|data-fleet="(\w)"[^>]*data-testid="routes-row"/g)].map(m => m[1] ?? m[2]), ['a', 'b', 'c', 'e', 'z', 'q'])
  assert.match(rowHtml(h, 'a'), /color-mix\(in srgb, #c0ffee var\(--head-mix\), #000\)/)
  assert.match(rowHtml(h, 'a'), /Fleet a/)
})

test('a routed row has one cell per leg, in route order, with name and mark: done, current, other open', () => {
  const row = rowHtml(html(), 'a')
  const ids = [...row.matchAll(/data-testid="routes-leg"[^>]*data-leg="(\w+)"|data-leg="(\w+)"[^>]*data-testid="routes-leg"/g)].map(m => m[1] ?? m[2])
  assert.deepEqual(ids, ['l1', 'l2', 'l3', 'l4'])
  const h = html()
  assert.match(text(cell(h, 'l1')), /^●\s*Harbour check/)
  assert.match(text(cell(h, 'l2')), /^◉\s*Open water/)
  assert.match(text(cell(h, 'l3')), /^○\s*Far shore/)
  assert.deepEqual(rowOf('a').legs.map((l: { current: boolean }) => l.current), [false, true, false, false])
  assert.deepEqual(rowOf('a').legs.map((l: { mark: string }) => l.mark), ['●', '◉', '○', '○'])
})

test('the count line shows active first (bold, ship mark) then docked (dim); a leg with no ships shows no counts', () => {
  const c = cell(html(), 'l2')
  assert.match(text(c), /⛵ 3 · 1/)
  assert.match(c, /<b[^>]*data-testid="count-active"[^>]*>[^<]*⛵[^<]*3/)
  assert.match(c, /data-testid="count-docked"[^>]*class="[^"]*dim|class="[^"]*dim[^"]*"[^>]*data-testid="count-docked"/)
  const empty = cell(html(), 'l4')
  assert.ok(empty.includes('Empty cove'))
  assert.doesNotMatch(empty, /count-active|count-docked|⛵|!\d/)
  assert.doesNotMatch(text(empty), /\d/)
})

test('the unrouted cell is last, counts ships without a leg or on an unknown leg, and shows only when there is one', () => {
  assert.deepEqual(rowOf('a').unrouted, { active: 1, docked: 1, needs: 1 })
  const h = html()
  const row = rowHtml(h, 'a')
  assert.ok(row.lastIndexOf('data-testid="routes-unrouted"') > row.lastIndexOf('data-testid="routes-leg"'))
  const c = cells(row, 'routes-unrouted')[0]
  assert.match(text(c), /unrouted/)
  assert.match(text(c), /⛵ 1 · 1/)
  assert.match(text(c), /!1/)
  assert.equal(rowOf('z').unrouted, null)
  assert.doesNotMatch(rowHtml(h, 'z'), /routes-unrouted/)
  assert.equal(rowOf('q').unrouted.active, 1)
})

test('a fleet without a route gets a totals line and a draft-brief button, no leg cells', () => {
  for (const id of ['b', 'c', 'e']) {
    const row = rowHtml(html(), id)
    assert.doesNotMatch(row, /routes-leg/, id)
    assert.match(row, /data-testid="draft-brief"/, id)
    assert.match(text(cells(row, 'routes-totals')[0] ?? ''), /⛵/, id)
  }
  assert.deepEqual(rowOf('b').totals, { active: 1, docked: 1, needs: 1 })
  assert.match(text(cells(rowHtml(html(), 'b'), 'routes-totals')[0]), /⛵ 1 · 1/)
  assert.match(text(cells(rowHtml(html(), 'b'), 'routes-totals')[0]), /!1/)
  assert.deepEqual(rowOf('e').totals, { active: 0, docked: 1, needs: 0 })
  assert.doesNotMatch(rowHtml(html(), 'a'), /draft-brief/)
})

test('the draft-brief button is a button and says draft brief', () => {
  const button = rowHtml(html(), 'b').match(/<button[^>]*data-testid="draft-brief"[^>]*>(.*?)<\/button>|<button[^>]*>[^<]*<\/button>/s)
  assert.ok(button)
  assert.match(text(button[0]), /draft brief/)
})

test('an unreadable brief says "brief unreadable"; a missing brief does not', () => {
  assert.match(text(rowHtml(html(), 'c')), /brief unreadable/)
  assert.doesNotMatch(text(rowHtml(html(), 'b')), /brief unreadable/)
  const missing = fleet('m', undefined, [ship('m1', null)])
  const row = rowHtml(routesHtml({ fleets: [missing], state: {}, now, sel: null }), 'm')
  assert.match(row, /draft-brief/)
})

test('an arrived route says arrived and marks no leg as current', () => {
  const row = rowHtml(html(), 'z')
  assert.match(row, /data-testid="routes-arrived"/)
  assert.match(text(row), /arrived/)
  assert.doesNotMatch(row, /◉/)
  assert.equal(rowOf('z').arrived, true)
  assert.ok(rowOf('z').legs.every((l: { current: boolean; mark: string }) => !l.current && l.mark === '●'))
  assert.doesNotMatch(rowHtml(html(), 'a'), /routes-arrived/)
})

test('per leg, active + docked equals the ships fleet level shows when that leg is picked', () => {
  const base = seaFleets(all, now)
  const shipsAtFleetLevel = (state: object) => shownSea({ fleets: base, view: { level: 'fleet', cursor: 'x' }, search: none, state }).find((f: { id: string }) => f.id === 'a')?.ships ?? []
  for (const l of legs) {
    const total = legOf('a', l.id).active + legOf('a', l.id).docked
    assert.equal(total, shipsAtFleetLevel(pickLeg({}, 'a', l.id)).length, l.id)
    assert.equal(total, legShips(seaFleets([mine], now)[0], pickLeg({}, 'a', l.id)).length, l.id)
  }
  assert.equal(legOf('a', 'l2').active + legOf('a', 'l2').docked, 4)
})

test('the unrouted cell equals the unrouted ships the default filter shows', () => {
  const base = seaFleets(all, now)
  const shown = shownSea({ fleets: base, view: { level: 'fleet', cursor: 'x' }, search: none, state: {} }).find((f: { id: string }) => f.id === 'a').ships
  const unrouted = shown.filter((s: { routed: boolean }) => !s.routed)
  const u = rowOf('a').unrouted
  assert.equal(u.active + u.docked, unrouted.length)
  assert.equal(u.needs, unrouted.filter((s: { needsCaptain: unknown }) => s.needsCaptain).length)
})

test('a selected leg is marked selected; the others are not; no selection marks nothing', () => {
  const h = html({ sel: { fleet: 'a', leg: 'l3' } })
  assert.match(cell(h, 'l3'), /aria-selected="true"/)
  for (const other of ['l1', 'l2', 'l4']) assert.doesNotMatch(cell(h, other), /aria-selected="true"/)
  assert.doesNotMatch(html(), /aria-selected="true"/)
})

test('selecting a leg opens the leg panel for it, and leaves the fleet leg filter alone', () => {
  const state = pickLeg({}, 'b', 'all')
  const before = JSON.stringify(state)
  const panel = legPanelFor({ fleets: all, sel: { fleet: 'a', leg: 'l3' } })
  assert.equal(panel, legPanelHtml(mine, pickLeg({}, 'a', 'l3')))
  assert.match(panel, /data-leg-panel="l3"/)
  assert.equal(legPanelFor({ fleets: all, sel: { fleet: 'a', leg: null } }), '')
  assert.equal(legPanelFor({ fleets: all, sel: null }), '')
  routesKey({ rows: routesModel({ fleets: all, state, now }), sel: { fleet: 'a', leg: 'l1' }, key: 'ArrowRight' })
  assert.equal(JSON.stringify(state), before)
  assert.equal(activeLeg(mine, state), 'l2')
})

test('arrow keys move between fleets and between legs, and stop at the ends', () => {
  const rows = routesModel({ fleets: all, state: {}, now })
  const go = (sel: object | null, key: string) => routesKey({ rows, sel, key })
  assert.deepEqual(go(null, 'ArrowDown'), { fleet: 'a', leg: null })
  assert.deepEqual(go({ fleet: 'a', leg: null }, 'ArrowDown').fleet, 'b')
  assert.equal(go({ fleet: 'q', leg: null }, 'ArrowDown').fleet, 'q')
  assert.equal(go({ fleet: 'b', leg: null }, 'ArrowUp').fleet, 'a')
  assert.equal(go({ fleet: 'a', leg: null }, 'ArrowUp').fleet, 'a')
  assert.deepEqual(go({ fleet: 'a', leg: null }, 'ArrowRight'), { fleet: 'a', leg: 'l1' })
  assert.deepEqual(go({ fleet: 'a', leg: 'l1' }, 'ArrowRight'), { fleet: 'a', leg: 'l2' })
  assert.deepEqual(go({ fleet: 'a', leg: 'l4' }, 'ArrowRight'), { fleet: 'a', leg: 'l4' })
  assert.deepEqual(go({ fleet: 'a', leg: 'l3' }, 'ArrowLeft'), { fleet: 'a', leg: 'l2' })
  assert.deepEqual(go({ fleet: 'a', leg: 'l1' }, 'ArrowLeft'), { fleet: 'a', leg: 'l1' })
  assert.deepEqual(go({ fleet: 'b', leg: null }, 'ArrowRight'), { fleet: 'b', leg: null })
  assert.deepEqual(go({ fleet: 'a', leg: 'l2' }, 'x'), { fleet: 'a', leg: 'l2' })
})

test('Enter zooms into the fleet with the selected leg picked, like a click on its leg chip', () => {
  const state = pickLeg({}, 'z', 'd1')
  const out = enterRoutes({ fleets: all, sel: { fleet: 'a', leg: 'l3' }, state })
  assert.equal(out.fleet, 'a')
  assert.deepEqual(out.state, pickLeg(state, 'a', 'l3'))
  assert.equal(activeLeg(mine, out.state), 'l3')
  assert.deepEqual(legShips(mine, out.state).map((s: { ship: string }) => s.ship), ['s8'])
  assert.deepEqual(state, pickLeg({}, 'z', 'd1'))
})

test('Enter with no leg selected zooms in with the default filter; with nothing selected it does nothing', () => {
  const state = pickLeg({}, 'z', 'd1')
  const out = enterRoutes({ fleets: all, sel: { fleet: 'a', leg: null }, state })
  assert.equal(out.fleet, 'a')
  assert.deepEqual(out.state, state)
  assert.equal(activeLeg(mine, out.state), 'l2')
  assert.equal(enterRoutes({ fleets: all, sel: null, state }), null)
})

test('the view choice defaults to ships and is read and written under fleet.view', () => {
  const data: Record<string, string> = {}
  const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) }
  assert.equal(VIEW_KEY, 'fleet.view')
  assert.equal(readView(storage), 'ships')
  writeView(storage, 'routes')
  assert.equal(data['fleet.view'], 'routes')
  assert.equal(readView(storage), 'routes')
  writeView(storage, 'ships')
  assert.equal(readView(storage), 'ships')
})

test('a failing or odd storage means ships, and a failed write does not throw', () => {
  const boom = () => { throw new Error('blocked') }
  assert.equal(readView({ getItem: boom, setItem: boom }), 'ships')
  assert.doesNotThrow(() => writeView({ getItem: boom, setItem: boom }, 'routes'))
  assert.equal(readView({ getItem: () => 'sideways', setItem: boom }), 'ships')
  assert.equal(readView({ getItem: () => null, setItem: boom }), 'ships')
  assert.equal(readView(undefined), 'ships')
  assert.doesNotThrow(() => writeView(undefined, 'routes'))
})

test('r flips between the two views', () => {
  assert.equal(nextView('ships'), 'routes')
  assert.equal(nextView('routes'), 'ships')
})

test('names are escaped in the routes view', () => {
  const bad = fleet('x', brief([leg('x1', '<img src=x onerror=1>', 'open')]), [ship('x9', 'x1')])
  bad.name = '<script>alert(1)</script>'
  const h = routesHtml({ fleets: [bad], state: {}, now, sel: null })
  assert.doesNotMatch(h, /<img src=x|<script>/)
  assert.match(h, /&#60;img src=x/)
  assert.match(h, /&#60;script&#62;/)
})

test('the crumb hint mentions r routes at armada level only', () => {
  assert.match(crumbHint('armada'), /r routes/)
  assert.doesNotMatch(crumbHint('fleet'), /r routes/)
  assert.doesNotMatch(crumbHint('ship'), /r routes/)
})

// --- Change after captain test: routed fleets always get a row ---
const voyage = fleet('v', brief([leg('v1', 'Playtest', 'open'), leg('v2', 'Launch', 'open')]), [])
const moored = fleet('m', brief([leg('m1', 'Playtest', 'open')]), [ship('m1s', 'm1', 'done'), ship('m2s', null, 'done')])
const aged = fleet('o', brief([leg('o1', 'Playtest', 'open')]), [ship('o1s', 'o1', 'abandoned', { endedAt: now - (KEEP_DAYS + 2) * DAY })])
const idle = fleet('i', undefined, [])
const idleHarbour = fleet('h', noBrief('none'), [ship('h1', null, 'done')])
const arrivedEmpty = fleet('r', brief([leg('r1', 'Dock', 'done'), leg('r2', 'Berth', 'done')]), [])
const withEmpty = [mine, voyage, moored, aged, idle, idleHarbour, arrivedEmpty, bare]
const ids = (fleets: { id: string }[]) => fleets.map(f => f.id)
const chipOnly = { text: '', chip: 'needs', pick: null }
const textOnly = { text: 'b1', chip: 'all', pick: null }

test('routeFleets keeps a routed fleet with no ships at all', () => {
  const out = routeFleets({ fleets: withEmpty, search: none, now })
  assert.ok(ids(out).includes('v'))
  assert.deepEqual(out.find(f => f.id === 'v')?.ships, [])
})

test('routeFleets keeps a routed fleet whose ships are all in the harbour, and drops those ships', () => {
  const out = routeFleets({ fleets: withEmpty, search: none, now })
  assert.deepEqual(out.find(f => f.id === 'm')?.ships, [])
})

test('routeFleets keeps a routed fleet whose only ship is past the keep time', () => {
  const out = routeFleets({ fleets: withEmpty, search: none, now })
  assert.deepEqual(out.find(f => f.id === 'o')?.ships, [])
})

test('routeFleets hides a fleet with no route and no ship on the sea (no ships, or harbour only)', () => {
  const out = ids(routeFleets({ fleets: withEmpty, search: none, now }))
  assert.ok(!out.includes('i'))
  assert.ok(!out.includes('h'))
})

test('routeFleets keeps an unrouted fleet that has a ship on the sea, and trims its harbour ships', () => {
  const out = routeFleets({ fleets: withEmpty, search: none, now })
  assert.deepEqual(out.find(f => f.id === 'b')?.ships.map(s => s.ship), ['b1', 'b2'])
  assert.ok(!out.find(f => f.id === 'a')?.ships.some(s => ['s6', 's7'].includes(s.ship)))
})

test('routeFleets keeps armada order', () => {
  assert.deepEqual(ids(routeFleets({ fleets: withEmpty, search: none, now })), ['a', 'v', 'm', 'o', 'r', 'b'])
})

test('with a text search the empty routed fleets and fleets with no match are dropped', () => {
  assert.deepEqual(ids(routeFleets({ fleets: withEmpty, search: textOnly, now })), ['b'])
})

test('with a chip active the empty routed fleets are dropped and fleets with a matching ship stay', () => {
  const out = ids(routeFleets({ fleets: withEmpty, search: chipOnly, now }))
  assert.ok(!out.includes('v') && !out.includes('m') && !out.includes('o') && !out.includes('r'))
  assert.deepEqual(out, ['a', 'b'])
})

test('with the search cleared the empty routed fleets come back', () => {
  assert.ok(ids(routeFleets({ fleets: withEmpty, search: textOnly, now })).indexOf('v') < 0)
  assert.ok(ids(routeFleets({ fleets: withEmpty, search: { text: '  ', chip: 'all', pick: null }, now })).includes('v'))
})

test('routesModel keeps a routed fleet with ships: [] and gives its legs zero counts and no unrouted cell', () => {
  const row = routesModel({ fleets: [voyage], state: {}, now })[0]
  assert.equal(row.id, 'v')
  assert.equal(row.route, true)
  assert.deepEqual(row.legs.map((l: { id: string }) => l.id), ['v1', 'v2'])
  assert.ok(row.legs.every((l: { active: number; docked: number; needs: number }) => l.active + l.docked + l.needs === 0))
  assert.equal(row.unrouted, null)
  assert.equal(row.arrived, false)
})

test('routesModel keeps a routed fleet whose ships are all in the harbour or old, and still hides an unrouted one with none on the sea', () => {
  const rows = routesModel({ fleets: [moored, aged, idleHarbour, idle, voyage], state: {}, now })
  assert.deepEqual(rows.map((r: { id: string }) => r.id), ['m', 'o', 'v'])
  assert.ok(rows.every((r: { unrouted: unknown }) => r.unrouted === null))
})

test('row html for an empty routed fleet has one cell per leg, with names and marks but no count lines and no !N', () => {
  const h = routesHtml({ fleets: [voyage], state: {}, now, sel: null })
  const row = rowHtml(h, 'v')
  assert.ok(row.includes('Fleet v'))
  assert.deepEqual([...row.matchAll(/data-leg="(\w+)"/g)].map(m => m[1]), ['v1', 'v2'])
  assert.match(text(cell(h, 'v1')), /^◉\s*Playtest$/)
  assert.match(text(cell(h, 'v2')), /^○\s*Launch$/)
  assert.doesNotMatch(row, /count-active|count-docked|count-needs|routes-unrouted|routes-totals|draft-brief|⛵|!\d/)
})

test('row html for routed fleets with only harbour ships or old ships shows no counts either', () => {
  const h = routesHtml({ fleets: [moored, aged], state: {}, now, sel: null })
  for (const id of ['m', 'o']) {
    assert.ok(rowHtml(h, id).includes('routes-leg'), id)
    assert.doesNotMatch(rowHtml(h, id), /count-active|count-docked|count-needs|routes-unrouted|⛵|!\d/, id)
  }
})

test('an arrived route with no ships still says arrived and marks every leg done', () => {
  const row = routesModel({ fleets: [arrivedEmpty], state: {}, now })[0]
  assert.equal(row.arrived, true)
  assert.ok(row.legs.every((l: { mark: string; current: boolean }) => l.mark === '●' && !l.current))
  const h = routesHtml({ fleets: [arrivedEmpty], state: {}, now, sel: null })
  assert.match(rowHtml(h, 'r'), /data-testid="routes-arrived"/)
  assert.doesNotMatch(rowHtml(h, 'r'), /◉|⛵/)
})

test('a selected leg on an empty routed fleet is marked selected', () => {
  const h = routesHtml({ fleets: [voyage], state: {}, now, sel: { fleet: 'v', leg: 'v2' } })
  assert.match(cell(h, 'v2'), /aria-selected="true"/)
  assert.doesNotMatch(cell(h, 'v1'), /aria-selected="true"/)
})

test('arrow keys reach the empty routed fleet and walk its legs', () => {
  const rows = routesModel({ fleets: routeFleets({ fleets: withEmpty, search: none, now }), state: {}, now })
  const order = rows.map((r: { id: string }) => r.id)
  assert.deepEqual(order, ['a', 'v', 'm', 'o', 'r', 'b'])
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'a', leg: null }, key: 'ArrowDown' }), { fleet: 'v', leg: null })
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'v', leg: null }, key: 'ArrowDown' }), { fleet: 'm', leg: null })
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'm', leg: null }, key: 'ArrowUp' }), { fleet: 'v', leg: null })
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'v', leg: null }, key: 'ArrowRight' }), { fleet: 'v', leg: 'v1' })
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'v', leg: 'v1' }, key: 'ArrowRight' }), { fleet: 'v', leg: 'v2' })
  assert.deepEqual(routesKey({ rows, sel: { fleet: 'v', leg: 'v2' }, key: 'ArrowRight' }), { fleet: 'v', leg: 'v2' })
})

test('Enter works on the empty routed fleet, with and without a leg picked, and the leg panel opens for it', () => {
  const fleets = routeFleets({ fleets: withEmpty, search: none, now })
  const state = {}
  assert.deepEqual(enterRoutes({ fleets, sel: { fleet: 'v', leg: null }, state }), { fleet: 'v', state })
  const out = enterRoutes({ fleets, sel: { fleet: 'v', leg: 'v2' }, state })
  assert.equal(out.fleet, 'v')
  assert.equal(activeLeg(voyage, out.state), 'v2')
  const panel = legPanelFor({ fleets, sel: { fleet: 'v', leg: 'v2' } })
  assert.match(panel, /data-leg-panel="v2"/)
})
