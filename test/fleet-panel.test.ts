import assert from 'node:assert/strict'
import { test } from 'node:test'

import { panelHtml } from '../web/panel.js'

const leg = (id: string, name: string, state: string) => ({ id, name, state, question: '', exit: '' })
const none = { status: 'none', summary: '', destination: '', draft: false, legs: [], currentLeg: null }
const route = (extra = {}) => ({
  status: 'ok', summary: 'Move the kelp barge', destination: 'Far shore dock', draft: false,
  legs: [leg('l1', 'Harbour check', 'done'), leg('l2', 'Open water', 'open')], currentLeg: 'l2', ...extra,
})
const member = { role: 'red', state: 'running', stale: false, updatedMs: 1000 }
const ship = (name: string, extra = {}) => ({
  ship: name, title: `title ${name}`, created: '2026-01-01T00:00:00Z', mrs: [{ crew: [member] }], needsCaptain: null, leg: null, routed: false, ...extra,
})
const fleet = (id: string, brief: object | undefined, ships: object[]) => ({ id, name: id.toUpperCase(), color: '#fff', ships, admirals: [], ...(brief ? { brief } : {}) })
const args = (fleets: object[], view: object, extra = {}) => ({ fleets: fleets as never, view, now: Date.now(), jump: {} as never, ...extra })

const routed = fleet('a', route(), [ship('a1', { leg: 'l2', routed: true }), ship('a2', { leg: 'ghost', routed: false }), ship('a3')])
const bare = fleet('b', none, [ship('b1'), ship('b2')])
const atFleet = { level: 'fleet', cursor: 'a1' }

test('fleet panel shows summary, destination and an open brief button at fleet level', () => {
  const html = panelHtml(args([routed], atFleet))
  assert.match(html, /data-testid="fleet-panel"/)
  assert.match(html, /Move the kelp barge/)
  assert.match(html, /Far shore dock/)
  assert.match(html, /<button[^>]*>\s*open brief\s*<\/button>/)
  assert.doesNotMatch(html, /draft/)
  assert.doesNotMatch(panelHtml(args([routed], { level: 'armada', cursor: 'a' })), /fleet-panel/)
  assert.doesNotMatch(panelHtml(args([routed], { level: 'ship', cursor: 'a1' })), /fleet-panel/)
})

test('fleet panel escapes brief text', () => {
  const html = panelHtml(args([fleet('a', route({ summary: '<img src=x onerror=1>' }), [ship('a1')])], atFleet))
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /&#60;img src=x/)
})

test('fleet panel is also in the short split layout', () => {
  assert.match(panelHtml(args([routed], atFleet, { split: true })), /data-testid="fleet-panel"/)
})

test('a draft brief shows a draft badge', () => {
  const html = panelHtml(args([fleet('a', route({ draft: true }), [ship('a1')])], atFleet))
  assert.match(html, /<[^>]*data-testid="draft-badge"[^>]*>\s*draft\s*</)
})

test('no brief shows one dim line and no button', () => {
  const html = panelHtml(args([bare], { level: 'fleet', cursor: 'b1' }))
  assert.match(html, /data-testid="fleet-panel"/)
  assert.match(html, /<p class="dim">no brief<\/p>/)
  assert.doesNotMatch(html, /open brief/)
})

test('an unreadable brief says so and has no button', () => {
  const html = panelHtml(args([fleet('a', { ...none, status: 'unreadable' }, [ship('a1')])], atFleet))
  assert.match(html, /<p class="dim">brief unreadable<\/p>/)
  assert.doesNotMatch(html, /open brief/)
})

test('leg tag shows the leg name in the rows of routed ships only', () => {
  const html = panelHtml(args([routed], { level: 'armada', cursor: 'a' }))
  const tags = [...html.matchAll(/data-testid="leg-tag"[^>]*>([^<]*)</g)].map(m => m[1])
  assert.deepEqual(tags, ['Open water'])
  const row = (name: string) => new RegExp(`<div class="row[^"]*"[^>]*data-ship="${name}">[\\s\\S]*?(?=<div class="row|</section>)`).exec(html)?.[0] ?? ''
  assert.match(row('a1'), /leg-tag/)
  assert.doesNotMatch(row('a2'), /leg-tag/)
  assert.doesNotMatch(row('a3'), /leg-tag/)
})

test('leg tag shows at fleet level and in the open ship view', () => {
  assert.match(panelHtml(args([routed], atFleet)), /data-testid="leg-tag"[^>]*>Open water</)
  const open = panelHtml(args([routed], { level: 'ship', cursor: 'a1' }, { split: true }))
  assert.match(/<section class="hud-block open-panel"[\s\S]*?<\/section>/.exec(open)?.[0] ?? '', /data-testid="leg-tag"[^>]*>Open water</)
})

test('a fleet without a brief gets no leg tags and an unchanged armada panel', () => {
  const view = { level: 'armada', cursor: 'b' }
  const html = panelHtml(args([bare], view))
  assert.doesNotMatch(html, /leg-tag|fleet-panel|no brief/)
  const legacy = fleet('b', undefined, [ship('b1'), ship('b2')])
  assert.equal(html, panelHtml(args([{ ...legacy, ships: legacy.ships.map(({ leg, routed, ...rest }: any) => rest) }], view)))
})
