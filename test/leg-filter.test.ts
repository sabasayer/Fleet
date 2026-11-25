import assert from 'node:assert/strict'
import { test } from 'node:test'

// @ts-expect-error plain JS module, not written yet
import { activeLeg, closeLegPanel, legPanelHtml, legShips, panelLeg, pickLeg, routeRowHtml, shownSea, stepLeg } from '../web/legfilter.js'
import { keyAction } from '../web/keys.js'
import { panelHtml } from '../web/panel.js'

// State is a plain object keyed by fleet id, `{}` at the start: nothing chosen yet, no leg panel.
const leg = (id: string, name: string, state: string, extra = {}) => ({ id, name, state, question: '', exit: '', ...extra })
const brief = (legs: object[], extra = {}) => ({
  status: 'ok', summary: 'Move the kelp barge', destination: 'Far shore dock', draft: false, legs,
  currentLeg: (legs as { id: string; state: string }[]).find(l => l.state === 'open')?.id ?? null, ...extra,
})
const member = { role: 'red', state: 'running', stale: false, updatedMs: 1000 }
const ship = (name: string, on: string | null) => ({
  ship: name, title: `title ${name}`, created: '2026-01-01T00:00:00Z', mrs: [{ crew: [member] }], needsCaptain: null, leg: on, routed: on !== null && on !== 'ghost',
})
const legs = [
  leg('l1', 'Harbour check', 'done', { question: 'Is the quay free?', exit: 'Quay signed off' }),
  leg('l2', 'Open water', 'open', { question: 'Which current?', exit: 'Charts agreed' }),
  leg('l3', 'Far shore', 'open'),
  leg('l4', 'Empty cove', 'open', { question: 'Anyone here?' }),
]
const fleet = (id: string, b: object | undefined, ships: object[]) => ({ id, name: id.toUpperCase(), color: '#fff', ships, admirals: [], ...(b ? { brief: b } : {}) })
const mine = fleet('a', brief(legs), [ship('s1', 'l1'), ship('s2', 'l2'), ship('s3', 'l2'), ship('s4', 'l3'), ship('u1', null), ship('g1', 'ghost')])
const arrived = fleet('z', brief([leg('d1', 'Dock', 'done'), leg('d2', 'Berth', 'done')]), [ship('z1', 'd1'), ship('z2', 'd2')])
const bare = fleet('b', { status: 'none', summary: '', destination: '', draft: false, legs: [], currentLeg: null }, [ship('b1', null)])
const names = (ships: { ship: string }[]) => ships.map(s => s.ship)
const atFleet = { level: 'fleet', cursor: 's2' }
const none = { text: '', chip: 'all', pick: null }
const shown = (fleets: object[], view: object, state: object, search = none) => shownSea({ fleets, view, search, state })
const shipsOf = (fleets: { id: string; ships: { ship: string }[] }[], id: string) => names(fleets.find(f => f.id === id)?.ships ?? [])

test('default filter is the current leg plus unrouted ships', () => {
  assert.equal(activeLeg(mine, {}), 'l2')
  assert.deepEqual(names(legShips(mine, {})), ['s2', 's3', 'u1', 'g1'])
})

test('a click on a leg shows that leg only, without unrouted ships; clicking the active chip again keeps it', () => {
  const state = pickLeg({}, 'a', 'l3')
  assert.equal(activeLeg(mine, state), 'l3')
  assert.deepEqual(names(legShips(mine, state)), ['s4'])
  assert.equal(activeLeg(mine, pickLeg(state, 'a', 'l3')), 'l3')
  assert.deepEqual(names(legShips(mine, pickLeg(state, 'a', 'l3'))), ['s4'])
  assert.deepEqual(names(legShips(mine, pickLeg({}, 'a', 'l1'))), ['s1'])
})

test('all clears the filter: every ship shows', () => {
  const state = pickLeg(pickLeg({}, 'a', 'l3'), 'a', 'all')
  assert.equal(activeLeg(mine, state), 'all')
  assert.deepEqual(names(legShips(mine, state)), ['s1', 's2', 's3', 's4', 'u1', 'g1'])
})

test('the filter is kept per fleet', () => {
  const state = pickLeg({}, 'a', 'l3')
  assert.equal(activeLeg(mine, state), 'l3')
  assert.equal(activeLeg(arrived, state), 'all')
})

test('] and [ move along the route from the current leg and stop at the ends', () => {
  assert.equal(activeLeg(mine, stepLeg({}, mine, 1)), 'l3')
  assert.equal(activeLeg(mine, stepLeg({}, mine, -1)), 'l1')
  let state = pickLeg({}, 'a', 'l3')
  state = stepLeg(state, mine, 1)
  assert.equal(activeLeg(mine, state), 'l4')
  assert.equal(activeLeg(mine, stepLeg(state, mine, 1)), 'l4')
  assert.equal(activeLeg(mine, stepLeg(pickLeg({}, 'a', 'l1'), mine, -1)), 'l1')
})

test('] and [ never reach all and never wrap', () => {
  let state = pickLeg({}, 'a', 'l1')
  for (let i = 0; i < 10; i++) state = stepLeg(state, mine, 1)
  assert.equal(activeLeg(mine, state), 'l4')
  for (let i = 0; i < 10; i++) state = stepLeg(state, mine, -1)
  assert.equal(activeLeg(mine, state), 'l1')
})

test('an arrived route defaults to all, and [ still moves along the legs', () => {
  assert.equal(activeLeg(arrived, {}), 'all')
  assert.deepEqual(names(legShips(arrived, {})), ['z1', 'z2'])
  assert.equal(activeLeg(arrived, stepLeg({}, arrived, -1)), 'd2')
})

test('filtered ships leave the sea at fleet level, and other fleets are untouched', () => {
  const sea = shown([mine, bare], atFleet, {})
  assert.deepEqual(shipsOf(sea, 'a'), ['s2', 's3', 'u1', 'g1'])
  assert.deepEqual(shipsOf(sea, 'b'), ['b1'])
  assert.deepEqual(shipsOf(shown([mine, bare], atFleet, pickLeg({}, 'a', 'l3')), 'a'), ['s4'])
})

test('the filter also holds at ship level, but the armada view shows every ship', () => {
  assert.deepEqual(shipsOf(shown([mine], { level: 'ship', cursor: 's2' }, {}), 'a'), ['s2', 's3', 'u1', 'g1'])
  assert.deepEqual(shipsOf(shown([mine], { level: 'armada', cursor: 'a' }, {}), 'a'), ['s1', 's2', 's3', 's4', 'u1', 'g1'])
  assert.deepEqual(shipsOf(shown([mine], { level: 'armada', cursor: 'a' }, pickLeg({}, 'a', 'l3')), 'a'), ['s1', 's2', 's3', 's4', 'u1', 'g1'])
})

test('a fleet without a route is never filtered', () => {
  assert.deepEqual(shipsOf(shown([bare], { level: 'fleet', cursor: 'b1' }, {}), 'b'), ['b1'])
})

test('a fleet without a route and without ships stays at fleet level', () => {
  const idle = fleet('i', undefined, [])

  assert.deepEqual(shown([idle], atFleet, {}).map((f: { id: string }) => f.id), ['i'])
})

test('search and the leg filter work together: a ship shows only if it passes both', () => {
  assert.deepEqual(shipsOf(shown([mine], atFleet, {}, { text: 's3', chip: 'all', pick: null }), 'a'), ['s3'])
  assert.deepEqual(shown([mine], atFleet, {}, { text: 's1', chip: 'all', pick: null }), [])
  assert.deepEqual(shipsOf(shown([mine], atFleet, pickLeg({}, 'a', 'all'), { text: 's1', chip: 'all', pick: null }), 'a'), ['s1'])
  assert.deepEqual(shipsOf(shown([mine], atFleet, {}, { text: 'title', chip: 'all', pick: null }), 'a'), ['s2', 's3', 'u1', 'g1'])
})

test('a leg with no ships hides every ship of the fleet', () => {
  assert.deepEqual(shown([mine], atFleet, pickLeg({}, 'a', 'l4')), [])
})

test('leg chips and ] [ open the leg panel for that leg; default and all do not', () => {
  assert.equal(panelLeg(mine, {}), null)
  assert.equal(panelLeg(mine, pickLeg({}, 'a', 'l3'))?.id, 'l3')
  assert.equal(panelLeg(mine, stepLeg({}, mine, 1))?.id, 'l3')
  assert.equal(panelLeg(mine, stepLeg({}, mine, -1))?.id, 'l1')
  assert.equal(panelLeg(mine, pickLeg(pickLeg({}, 'a', 'l3'), 'a', 'all')), null)
})

test('the leg panel closes when the view leaves fleet level, and stays at fleet level', () => {
  const open = pickLeg({}, 'a', 'l3')
  assert.equal(panelLeg(mine, closeLegPanel(open, atFleet))?.id, 'l3')
  assert.equal(panelLeg(mine, closeLegPanel(open, { level: 'armada', cursor: 'a' })), null)
  assert.equal(panelLeg(mine, closeLegPanel(open, { level: 'ship', cursor: 's4' })), null)
})

test('route row: one chip per leg by name with marks, the active chip on, and an all chip', () => {
  const html = routeRowHtml(mine, {})
  assert.match(html, /data-testid="route-row"/)
  const chips = [...html.matchAll(/<[^>]*data-testid="leg-chip"[^>]*>[\s\S]*?<\/[a-z]+>/g)].map(m => m[0])
  assert.equal(chips.length, 4)
  assert.deepEqual(chips.map(c => /data-leg="([^"]+)"/.exec(c)?.[1]), ['l1', 'l2', 'l3', 'l4'])
  assert.match(chips[0], /●[\s\S]*Harbour check/)
  assert.match(chips[1], /◉[\s\S]*Open water/)
  assert.match(chips[2], /○[\s\S]*Far shore/)
  assert.match(chips[3], /○[\s\S]*Empty cove/)
  assert.deepEqual(chips.map(c => /class="[^"]*\bon\b/.test(c)), [false, true, false, false])
  assert.match(html, /<[^>]*data-testid="leg-all"[^>]*data-leg="all"[^>]*>\s*all\s*</)
  assert.doesNotMatch(html, /arrived/)
  assert.equal((html.match(/class="[^"]*\bon\b/g) ?? []).length, 1)
})

test('route row highlights the chosen leg, or all', () => {
  const chosen = (state: object) => {
    const html = routeRowHtml(mine, state)
    return [...html.matchAll(/<[^>]*class="[^"]*\bon\b[^"]*"[^>]*>/g)].map(m => /data-leg="([^"]+)"/.exec(m[0])?.[1])
  }
  assert.deepEqual(chosen(pickLeg({}, 'a', 'l3')), ['l3'])
  assert.deepEqual(chosen(pickLeg({}, 'a', 'all')), ['all'])
})

test('route row of an arrived route says arrived, marks all done and highlights all', () => {
  const html = routeRowHtml(arrived, {})
  assert.match(html, /<[^>]*data-testid="route-arrived"[^>]*>\s*arrived\s*</)
  assert.equal((html.match(/●/g) ?? []).length, 2)
  assert.doesNotMatch(html, /◉|○/)
  assert.match(html, /<[^>]*class="[^"]*\bon\b[^"]*"[^>]*data-leg="all"|<[^>]*data-leg="all"[^>]*class="[^"]*\bon\b/)
})

test('route row escapes leg names', () => {
  const bad = fleet('a', brief([leg('x', '<img src=x onerror=1>', 'open')]), [ship('s', 'x')])
  const html = routeRowHtml(bad, {})
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /&#60;img src=x/)
})

test('no route row without a route: none, unreadable, no legs or no brief', () => {
  assert.match(routeRowHtml(mine, {}), /route-row/)
  assert.equal(routeRowHtml(bare, {}), '')
  assert.equal(routeRowHtml(fleet('c', { ...brief([]), status: 'unreadable' }, []), {}), '')
  assert.equal(routeRowHtml(fleet('c', brief([]), []), {}), '')
  assert.equal(routeRowHtml(fleet('c', undefined, []), {}), '')
})

test('leg panel shows name, state, current, question, exit and the ships as links', () => {
  const html = legPanelHtml(mine, pickLeg({}, 'a', 'l2'))
  assert.match(html, /data-testid="leg-panel"/)
  assert.match(html, /Open water/)
  assert.match(html, /<[^>]*data-testid="leg-state"[^>]*>[^<]*open[^<]*current/)
  assert.match(html, /<[^>]*data-testid="leg-question"[^>]*>[^<]*Which current\?/)
  assert.match(html, /<[^>]*data-testid="leg-exit"[^>]*><b>Exit:<\/b> Charts agreed/)
  const links = [...html.matchAll(/<a[^>]*data-testid="leg-ship"[^>]*>/g)].map(m => /data-ship="([^"]+)"/.exec(m[0])?.[1])
  assert.deepEqual(links, ['s2', 's3'])
  assert.match(html, /title s2/)
})

test('leg panel of a done leg says done and not current; an open leg that is not first is just open', () => {
  const done = legPanelHtml(mine, pickLeg({}, 'a', 'l1'))
  assert.match(done, /data-testid="leg-state"[^>]*>[^<]*done/)
  assert.doesNotMatch(/data-testid="leg-state"[^>]*>[^<]*/.exec(done)?.[0] ?? 'x', /current/)
  const later = legPanelHtml(mine, pickLeg({}, 'a', 'l3'))
  assert.match(later, /data-testid="leg-state"[^>]*>[^<]*open/)
  assert.doesNotMatch(/data-testid="leg-state"[^>]*>[^<]*/.exec(later)?.[0] ?? 'x', /current/)
})

test('leg panel hides a missing question or exit', () => {
  const html = legPanelHtml(mine, pickLeg({}, 'a', 'l3'))
  assert.match(html, /data-testid="leg-panel"/)
  assert.doesNotMatch(html, /leg-question|leg-exit/)
  const noExit = legPanelHtml(mine, pickLeg({}, 'a', 'l4'))
  assert.match(noExit, /leg-question/)
  assert.doesNotMatch(noExit, /leg-exit/)
})

test('a leg with no ships shows only its text: no list, no no-ships line', () => {
  const html = legPanelHtml(mine, pickLeg({}, 'a', 'l4'))
  assert.match(html, /Empty cove/)
  assert.match(html, /Anyone here\?/)
  assert.doesNotMatch(html, /leg-ship|<ul|<li|no ships|No ships/i)
})

test('leg panel escapes the brief text', () => {
  const bad = fleet('a', brief([leg('x', 'N', 'open', { question: '<b>q</b>', exit: '<i>e</i>' })]), [ship('s', 'x')])
  const html = legPanelHtml(bad, pickLeg({}, 'a', 'x'))
  assert.doesNotMatch(html, /<b>q|<i>e/)
  assert.match(html, /&#60;b&#62;q/)
})

test('no leg panel while default, on all, or for a fleet without a route', () => {
  assert.equal(legPanelHtml(mine, {}), '')
  assert.equal(legPanelHtml(mine, pickLeg({}, 'a', 'all')), '')
  assert.equal(legPanelHtml(bare, pickLeg({}, 'b', 'l1')), '')
  assert.match(legPanelHtml(mine, pickLeg({}, 'a', 'l1')), /leg-panel/)
})

const args = (fleets: object[], view: object, extra = {}) => ({ fleets: fleets as never, view, now: Date.now(), jump: {} as never, ...extra })

test('the side panel puts the leg panel in place of the fleet panel while a leg is selected, also in the split layout', () => {
  const open = pickLeg({}, 'a', 'l3')
  for (const split of [false, true]) {
    const html = panelHtml(args([mine], atFleet, { legs: open, split }))
    assert.match(html, /data-testid="leg-panel"/)
    assert.doesNotMatch(html, /data-testid="fleet-panel"/)
  }
  const normal = panelHtml(args([mine], atFleet, { legs: {} }))
  assert.match(normal, /data-testid="fleet-panel"/)
  assert.doesNotMatch(normal, /leg-panel/)
  assert.match(panelHtml(args([mine], atFleet, { legs: pickLeg(open, 'a', 'all') })), /fleet-panel/)
})

test('the side panel shows no leg panel outside fleet level', () => {
  const open = pickLeg({}, 'a', 'l3')
  assert.doesNotMatch(panelHtml(args([mine], { level: 'armada', cursor: 'a' }, { legs: open })), /leg-panel/)
  assert.doesNotMatch(panelHtml(args([mine], { level: 'ship', cursor: 's4' }, { legs: open })), /leg-panel/)
})

test('[ and ] act at fleet level with a route, and not while typing, without a route or at armada', () => {
  const press = (key: string, extra = {}) => keyAction({ key, ship: null, typing: false, level: 'fleet', route: true, ...extra } as never)
  assert.equal(press(']'), 'leg-next')
  assert.equal(press('['), 'leg-prev')
  assert.equal(press(']', { ship: { ship: 's2', session: 's', life: { actions: [] } } }), 'leg-next')
  assert.equal(press(']', { level: 'ship' }), 'leg-next')
  for (const key of [']', '[']) {
    assert.equal(press(key, { typing: true }), null)
    assert.equal(press(key, { route: false }), null)
    assert.equal(press(key, { level: 'armada' }), null)
  }
})
