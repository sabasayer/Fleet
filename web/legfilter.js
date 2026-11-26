import { shownFleets } from './search.js'

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

export const hasRoute = fleet => fleet?.brief?.status === 'ok' && fleet.brief.legs.length > 0

export const currentIndex = fleet => fleet.brief.legs.findIndex(leg => leg.state === 'open')

const chosen = (fleet, state) => {
  const pick = state[fleet.id]?.pick

  return pick === 'all' || fleet.brief.legs.some(leg => leg.id === pick) ? pick : null
}

export function activeLeg(fleet, state) {
  if (!hasRoute(fleet)) return 'all'
  const pick = chosen(fleet, state)
  if (pick) return pick
  const at = currentIndex(fleet)

  return at < 0 ? 'all' : fleet.brief.legs[at].id
}

export function legShips(fleet, state) {
  if (!hasRoute(fleet)) return fleet.ships
  const active = activeLeg(fleet, state)
  if (active === 'all') return fleet.ships
  const explicit = chosen(fleet, state) !== null

  return fleet.ships.filter(ship => (ship.routed ? ship.leg === active : !explicit))
}

// State is a plain object keyed by fleet id: `{ [fleetId]: { pick, panel } }`. Nothing chosen yet means `{}`.
export const pickLeg = (state, fleetId, leg) => ({ ...state, [fleetId]: { pick: leg, panel: leg !== 'all' } })

export function stepLeg(state, fleet, step) {
  if (!hasRoute(fleet)) return state
  const legs = fleet.brief.legs
  const active = activeLeg(fleet, state)
  const from = active === 'all' ? (currentIndex(fleet) < 0 ? legs.length : currentIndex(fleet)) : legs.findIndex(leg => leg.id === active)
  const at = Math.min(legs.length - 1, Math.max(0, from + step))

  return pickLeg(state, fleet.id, legs[at].id)
}

export function panelLeg(fleet, state) {
  const entry = state[fleet?.id]
  if (!hasRoute(fleet) || !entry?.panel || entry.pick === 'all') return null

  return fleet.brief.legs.find(leg => leg.id === entry.pick) ?? null
}

export function closeLegPanel(state, view) {
  if (view.level === 'fleet' || !Object.values(state).some(entry => entry.panel)) return state

  return Object.fromEntries(Object.entries(state).map(([id, entry]) => [id, { ...entry, panel: false }]))
}

export function shownSea({ fleets, view, search, state }) {
  const filtered = view.level === 'armada' ? fleets : fleets.map(fleet => (hasRoute(fleet) ? { ...fleet, ships: legShips(fleet, state) } : fleet)).filter(fleet => !hasRoute(fleet) || fleet.ships.length > 0)

  return shownFleets(filtered, search)
}

export const unfilteredSearch = { text: '', chip: 'all', pick: null }

export const mark = (leg, index, current) => (leg.state === 'done' ? '●' : index === current ? '◉' : '○')

export function routeRowHtml(fleet, state) {
  if (!hasRoute(fleet)) return ''
  const active = activeLeg(fleet, state)
  const current = currentIndex(fleet)
  const chips = fleet.brief.legs
    .map((leg, i) => `<span class="chip${leg.id === active ? ' on' : ''}" role="button" data-testid="leg-chip" data-leg="${escapeHtml(leg.id)}">${mark(leg, i, current)} ${escapeHtml(leg.name)}</span>`)
    .join('')
  const arrived = current < 0 ? '<span class="dim" data-testid="route-arrived">arrived</span>' : ''

  return `<div class="route-row" data-testid="route-row">${arrived}${chips}<span class="chip${active === 'all' ? ' on' : ''}" role="button" data-testid="leg-all" data-leg="all">all</span></div>`
}

export function legPanelHtml(fleet, state) {
  const leg = panelLeg(fleet, state)
  if (!leg) return ''
  const current = fleet.brief.legs.find(l => l.state === 'open')?.id === leg.id
  const ships = fleet.ships.filter(ship => ship.routed && ship.leg === leg.id)
  const list = ships.length > 0 ? `<p class="leg-ships">${ships.map(ship => `<a class="leg-ship" data-testid="leg-ship" data-ship="${escapeHtml(ship.ship)}" data-leg-ship>${escapeHtml(ship.title)}</a>`).join('')}</p>` : ''

  return `<section class="hud-block leg-panel" data-testid="leg-panel" data-leg-panel="${escapeHtml(leg.id)}"><h3>${escapeHtml(leg.name)}</h3><p class="dim" data-testid="leg-state">${leg.state === 'done' ? 'done' : `open${current ? ' · current' : ''}`}</p>${leg.question ? `<p data-testid="leg-question">${escapeHtml(leg.question)}</p>` : ''}${leg.exit ? `<p data-testid="leg-exit"><b>Exit:</b> ${escapeHtml(leg.exit)}</p>` : ''}${list}</section>`
}
