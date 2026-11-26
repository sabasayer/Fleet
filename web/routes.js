import { currentIndex, hasRoute, legPanelHtml, legShips, mark, pickLeg } from './legfilter.js'
import { onSea } from './life.js'
import { isActive as searching, shownFleets } from './search.js'

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

export const VIEW_KEY = 'fleet.view'

export function readView(storage) {
  try {
    return storage?.getItem(VIEW_KEY) === 'routes' ? 'routes' : 'ships'
  } catch {
    return 'ships'
  }
}

export function writeView(storage, view) {
  try {
    storage?.setItem(VIEW_KEY, view)
  } catch {}
}

export const nextView = view => (view === 'routes' ? 'ships' : 'routes')

export const crumbHint = level => `(↑↓ move · → in · ← out · o scouting · / search${level === 'armada' ? ' · r routes' : ''} · ? keys)`

const isActive = ship => ['sailing', 'in_review'].includes(ship.life?.stage)

// Same rule for every cell: ships already on the sea, split into active and docked, plus how many need the captain.
const count = ships => ({ active: ships.filter(isActive).length, docked: ships.filter(ship => !isActive(ship)).length, needs: ships.filter(ship => ship.needsCaptain).length })

const listed = (fleets, now) =>
  fleets.map(fleet => ({ ...fleet, ships: fleet.ships.filter(ship => onSea(ship, now)) })).filter(fleet => hasRoute(fleet) || fleet.ships.length > 0)

// Fleets the routes view lists: every routed fleet (even with no ship on the sea) plus every fleet with a ship on the sea.
// An active search keeps only fleets with a matching ship.
export function routeFleets({ fleets, search, now }) {
  return searching(search) ? shownFleets(listed(fleets, now), search) : listed(fleets, now)
}

export function routesModel({ fleets, now }) {
  return listed(fleets, now).map(fleet => {
    const base = { id: fleet.id, name: fleet.name, color: fleet.color, status: fleet.brief?.status ?? 'none' }
    if (!hasRoute(fleet)) return { ...base, route: false, legs: [], unrouted: null, arrived: false, totals: count(fleet.ships) }
    const at = currentIndex(fleet)
    const legs = fleet.brief.legs.map((leg, i) => ({ id: leg.id, name: leg.name, mark: mark(leg, i, at), current: i === at, ...count(legShips(fleet, pickLeg({}, fleet.id, leg.id))) }))
    const unrouted = count(legShips(fleet, {}).filter(ship => !ship.routed))

    return { ...base, route: true, legs, unrouted: unrouted.active + unrouted.docked > 0 ? unrouted : null, arrived: at < 0, totals: null }
  })
}

const countsHtml = ({ active, docked, needs }) =>
  `<span class="counts"><b data-testid="count-active">⛵ ${active}</b> · <span class="dim" data-testid="count-docked">${docked}</span>${needs > 0 ? ` <span class="needs" data-testid="count-needs">!${needs}</span>` : ''}</span>`

function rowHtml(row, sel) {
  const fleetSel = sel?.fleet === row.id
  const head = `<span class="rname" data-testid="routes-name" data-open-fleet="${escapeHtml(row.id)}" style="color:color-mix(in srgb, ${escapeHtml(row.color)} var(--head-mix), #000)">${escapeHtml(row.name)}</span>`
  let body
  if (row.route) {
    const legs = row.legs
      .map(leg => `<div class="rcell" role="button" data-testid="routes-leg" data-leg="${escapeHtml(leg.id)}"${fleetSel && sel.leg === leg.id ? ' aria-selected="true"' : ''}><span class="lname">${leg.mark} ${escapeHtml(leg.name)}</span>${leg.active + leg.docked > 0 ? countsHtml(leg) : ''}</div>`)
      .join('')
    const unrouted = row.unrouted ? `<div class="rcell" data-testid="routes-unrouted"><span class="lname dim">unrouted</span>${countsHtml(row.unrouted)}</div>` : ''
    body = `${row.arrived ? '<span class="dim" data-testid="routes-arrived">arrived</span>' : ''}${legs}${unrouted}`
  } else {
    const note = row.status === 'unreadable' ? '<span class="dim">brief unreadable</span>' : ''
    body = `<div class="rcell rtotals" data-testid="routes-totals">${countsHtml(row.totals)}</div>${note}<button type="button" data-testid="draft-brief">draft brief</button>`
  }

  return `<div class="routes-row${fleetSel ? ' sel' : ''}" data-testid="routes-row" data-fleet="${escapeHtml(row.id)}">${head}${body}</div>`
}

export const routesHtml = ({ fleets, state, now, sel }) => routesModel({ fleets, state, now }).map(row => rowHtml(row, sel)).join('')

export function legPanelFor({ fleets, sel }) {
  const fleet = sel?.leg ? fleets.find(f => f.id === sel.fleet) : null

  return fleet ? legPanelHtml(fleet, pickLeg({}, fleet.id, sel.leg)) : ''
}

export function routesKey({ rows, sel, key }) {
  const at = rows.findIndex(row => row.id === sel?.fleet)
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const to = at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + (key === 'ArrowDown' ? 1 : -1)))

    return rows[to] ? { fleet: rows[to].id, leg: to === at ? sel.leg : null } : sel
  }
  if ((key === 'ArrowLeft' || key === 'ArrowRight') && at >= 0) {
    const legs = rows[at].legs
    const from = legs.findIndex(leg => leg.id === sel.leg)
    const to = Math.min(legs.length - 1, Math.max(0, from < 0 ? 0 : from + (key === 'ArrowRight' ? 1 : -1)))

    return legs.length === 0 || (from < 0 && key === 'ArrowLeft') ? sel : { fleet: sel.fleet, leg: legs[to].id }
  }

  return sel
}

export function enterRoutes({ fleets, sel, state }) {
  if (!sel || !fleets.some(fleet => fleet.id === sel.fleet)) return null

  return { fleet: sel.fleet, state: sel.leg ? pickLeg(state, sel.fleet, sel.leg) : state }
}
