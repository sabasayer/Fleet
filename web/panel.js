import { memberColor, STATE } from './art.js'
import { theme } from './theme.js'
import { jumpHtml } from './jump.js'
import { stepperHtml } from './steps.js'
import { startingHtml } from './newship.js'
import { crewOf, currentIndex, focusFleet } from './layout.js'
import { buttonsHtml, harbourOf, lifeState, LIFE_COLOR, LIFE_TAG, onSea, seaFleets, shipPhase, ZONE_NAME, ZONES } from './life.js'
import { isActive, matching, pickedName } from './search.js'
import { legPanelHtml, shownSea, unfilteredSearch } from './legfilter.js'

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

export const needsColor = needs => (needs?.kind === 'failed' ? STATE.failed : theme.gold)

export function updatedAt(ship) {
  const times = ship.mrs.flatMap(mr => mr.crew.map(m => m.updatedMs)).filter(Number.isFinite)

  return times.length > 0 ? Math.max(...times) : Date.parse(ship.created) || 0
}

const waitingFirst = (a, b) => updatedAt(a) - updatedAt(b)

export const allShips = fleets => fleets.flatMap(fleet => fleet.ships.map(ship => ({ ship, fleet })))

export const waitingShips = fleets => allShips(fleets).filter(e => e.ship.needsCaptain).sort((a, b) => waitingFirst(a.ship, b.ship))

const rank = ship => (ship.needsCaptain ? 0 : lifeState(ship) === 'sailing' ? 1 : ZONES.includes(lifeState(ship)) ? 2 : 3)

const byRank = (a, b) => rank(a.ship) - rank(b.ship) || waitingFirst(a.ship, b.ship)

export function listedShips(view, fleets) {
  const scope = view.level === 'armada' ? fleets : [focusFleet(view, fleets)].filter(Boolean)

  return allShips(scope).sort(byRank)
}

export function resultShips(fleets, search) {
  const entries = allShips(fleets)
  const hits = new Set(matching(entries.map(e => e.ship), search))

  return entries.filter(e => hits.has(e.ship)).sort(byRank)
}

export const openShipName = view => (view.level === 'armada' ? null : view.cursor)

export function ago(ms, now) {
  const minutes = Math.max(0, Math.floor((now - ms) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`

  return `${Math.floor(minutes / 1440)} d ago`
}

const badge = ship => (ship.needsCaptain ? `<span class="${ship.needsCaptain.kind === 'failed' ? 'fail' : 'needs'}">!</span>` : '')

const lifeTag = (life, crew) => {
  if (LIFE_TAG[life]) return `<span style="color:${LIFE_COLOR[life]}">${LIFE_TAG[life]}</span>`
  const at = crew[currentIndex(crew)]
  if (at) return `${escapeHtml(at.role)} ${escapeHtml(at.state)}`

  return crew.length > 0 ? 'crew done' : 'no crew'
}

const reached = ship => (ship.life?.stage === 'done' ? ZONES.length : ZONES.indexOf(ship.life?.stage) + 1)

const bar = (crew, ship) =>
  `<div class="bar">${crew.map(m => `<span title="${escapeHtml(m.role)} ${escapeHtml(m.state)}" style="background:${memberColor(m)}"></span>`).join('')}${ZONES.map((zone, k) => `<span class="zone-step" title="${ZONE_NAME[zone]}" style="opacity:${k < reached(ship) ? 1 : 0.2}"></span>`).join('')}</div>`

const safeUrl = text => (/^https?:\/\//i.test(text ?? '') ? text : null)

const LINK_KINDS = [
  { match: /linear\.app/i, icon: 'L', name: 'Linear', ref: /\/issue\/([A-Za-z0-9]+-\d+)/, prefix: '' },
  { match: /github\.com/i, icon: 'GH', name: 'GitHub', ref: /\/(?:issues|pull)\/(\d+)/, prefix: '#' },
  { match: /gitlab\./i, icon: 'GL', name: 'GitLab', ref: /\/merge_requests\/(\d+)/, prefix: '!' },
  { match: /notion\.(?:so|com)/i, icon: 'N', name: 'Notion', ref: /$^/, prefix: '' },
]

export function linkChip(url) {
  const safe = safeUrl(url)
  if (!safe) return ''
  const kind = LINK_KINDS.find(k => k.match.test(safe)) ?? { icon: '↗', name: new URL(safe).hostname, ref: /$^/, prefix: '' }
  const found = safe.match(kind.ref)
  const text = found ? `${kind.prefix}${found[1]}` : ''

  return `<a class="ref" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${kind.name}: ${safe}`)}"><span class="ref-icon">${kind.icon}</span>${escapeHtml(text)}</a>`
}

const linksHtml = ship => {
  const chips = [ship.task, ...ship.mrs.map(mr => mr.url)].map(url => linkChip(url)).filter(Boolean)

  return chips.length > 0 ? `<p class="links">${chips.join('')}</p>` : ''
}

const legTag = (ship, fleet) => {
  const name = ship.routed ? fleet.brief?.legs?.find(l => l.id === ship.leg)?.name : null

  return name ? ` <span class="leg-tag" data-testid="leg-tag">${escapeHtml(name)}</span>` : ''
}

function fleetBlock(fleet, message) {
  const brief = fleet?.brief
  if (!brief) return ''
  const head = `<section class="hud-block fleet-panel" data-testid="fleet-panel" data-fleet-panel="${escapeHtml(fleet.id)}"><h3>${escapeHtml(fleet.name)}</h3>`
  if (brief.status !== 'ok') return `${head}<p class="dim">${brief.status === 'none' ? 'no brief' : 'brief unreadable'}</p></section>`
  const note = message?.fleet === fleet.id ? `<p class="jump-msg bad">${escapeHtml(message.text)}</p>` : ''

  return `${head}${brief.draft ? '<span class="badge" data-testid="draft-badge">draft</span>' : ''}${brief.summary ? `<p>${escapeHtml(brief.summary)}</p>` : ''}${brief.destination ? `<p class="dim">Destination: ${escapeHtml(brief.destination)}</p>` : ''}<div class="buttons"><button data-open-brief="${escapeHtml(fleet.id)}">open brief</button></div>${note}</section>`
}

const goal = (ship, tag = '') => `<p>Goal: ${escapeHtml(ship.title)}${tag}</p>${ship.convoy ? `<p class="dim">Convoy: ${escapeHtml(ship.convoy)}</p>` : ''}${linksHtml(ship)}`

const mrStates = ship =>
  ship.mrs.length > 1 && ship.life ? `<p class="dim">${ship.life.mrs.map(m => `MR ${m.n}: ${ZONE_NAME[m.state] ?? m.state}`).join(' · ')}</p>` : ''

function openView(ship, jump, confirm, tag = '') {
  return `<div class="open">
    ${goal(ship, tag)}
    ${ship.mrs.length > 0 && ship.mrs.every(mr => safeUrl(mr.url)) ? '' : `<p class="dim">${ship.mrs.length} ${ship.mrs.length === 1 ? 'MR' : 'MRs'}</p>`}
    ${mrStates(ship)}
    ${(ship.checks ?? []).map(c => `<p class="dim">MR ${c.n} ${escapeHtml(c.text)} · ${ago(c.at, Date.now())}</p>`).join('')}
    <div class="buttons" data-slot="state-buttons">${buttonsHtml(ship, escapeHtml, confirm)}</div>
    ${jumpHtml(ship, jump)}
    ${stepperHtml(crewOf(ship))}
  </div>`
}

function shipRow({ ship, fleet }, open, now, showFleet, jump, confirm, picked = false, inline = true) {
  const crew = crewOf(ship)
  const need = ship.needsCaptain
  const life = lifeState(ship)
  const scouting = shipPhase(ship) === 'scouting'
  const phase = scouting ? 'scouting' : lifeTag(life, crew)
  const fleetName = showFleet ? ` <span class="dim">· ${escapeHtml(fleet.name)}</span>` : ''

  return `<div class="row${need ? ' hot' : ''}${open ? ' cur' : ''}${picked ? ' pick' : ''}" data-ship="${escapeHtml(ship.ship)}">
    ${badge(ship)} <b>${escapeHtml(ship.title)}</b> <span class="dim">${escapeHtml(ship.ship)}</span>${fleetName}${open && inline ? '' : legTag(ship, fleet)}<br>
    ${need ? `<span style="color:${needsColor(need)}">Waiting for you: ${escapeHtml(need.reason)}</span><br>` : ''}
    <span class="dim">${phase} · ${ago(updatedAt(ship), now)}</span>
    ${scouting ? '' : bar(crew, ship)}
    ${open && inline ? openView(ship, jump, confirm, legTag(ship, fleet)) : ''}
  </div>`
}

const dockedLabel = (ship, now) => (ship.life.endedAt === null ? 'docked' : `docked ${ago(ship.life.endedAt, now)}`)

function harbourRow({ ship, fleet }, open, now, jump, confirm, picked = false, inline = true) {
  const mrCount = `${ship.mrs.length} ${ship.mrs.length === 1 ? 'MR' : 'MRs'}`
  const summary = shipPhase(ship) === 'turned_back' ? escapeHtml(ship.outcome) : mrCount

  return `<div class="row${open ? ' cur' : ''}${picked ? ' pick' : ''}" data-ship="${escapeHtml(ship.ship)}" data-harbour>
    <b>${escapeHtml(ship.title)}</b> <span class="dim">${escapeHtml(ship.ship)} · ${escapeHtml(fleet.name)}</span><br>
    <span class="dim">${dockedLabel(ship, now)} · ${summary}</span>
    ${open && inline ? openView(ship, jump, confirm) : ''}
  </div>`
}

function harbourSection(fleets, view, now, opened, jump, confirm, inline) {
  const scope = view.level === 'armada' ? fleets : fleets.filter(f => f.id === focusFleet(view, fleets)?.id)
  const { docked, hidden } = harbourOf(scope, now)
  const rows = docked.map(entry => harbourRow(entry, entry.ship.ship === opened, now, jump, confirm, false, inline)).join('')

  return `<section class="hud-block harbour-panel"><h3>⚓ harbour (${docked.length})${hidden ? ` <span class="dim">+${hidden} hidden</span>` : ''}</h3>${rows || '<p class="dim">No ships docked.</p>'}</section>`
}

function resultsHtml(all, search, view, now, opened, jump, confirm, inline) {
  const entries = resultShips(all, search)
  const openName = opened ?? openShipName(view)
  const pick = pickedName(entries.map(e => e.ship.ship), search.pick)
  const rows = entries
    .map(entry => {
      const open = entry.ship.ship === openName
      const picked = entry.ship.ship === pick

      return onSea(entry.ship, now) ? shipRow(entry, open, now, true, jump, confirm, picked, inline) : harbourRow(entry, open, now, jump, confirm, picked, inline)
    })
    .join('')

  return `<section class="hud-block results-panel"><h3>results (${entries.length})</h3>${rows || '<p class="dim">No ships match.</p>'}</section>`
}

function openBlock(all, view, now, opened, jump, confirm) {
  const name = opened ?? openShipName(view)
  const entry = allShips(all).find(e => e.ship.ship === name)
  const ship = entry?.ship

  return ship ? `<section class="hud-block open-panel" data-open="${escapeHtml(ship.ship)}"><h3>${escapeHtml(ship.title)}</h3>${openView(ship, jump, confirm, legTag(ship, entry.fleet))}</section>` : ''
}

export function panelHtml({ fleets: all, view, now, opened = null, jump, starting = [], confirm = null, search = null, split = false, briefMessage = null, legs = {} }) {
  const inline = !split
  const startingBlock = startingHtml(starting, now)
  if (all.length === 0) return startingBlock
  const focus = focusFleet(view, all)
  const top = `${view.level === 'fleet' ? legPanelHtml(focus, legs) || fleetBlock(focus, briefMessage) : ''}${split ? openBlock(all, view, now, opened, jump, confirm) : ''}`
  if (search && isActive(search)) return `${top}${startingBlock}${resultsHtml(all, search, view, now, opened, jump, confirm, inline)}`
  const fleets = shownSea({ fleets: seaFleets(all, now), view, search: unfilteredSearch, state: legs })
  const waiting = waitingShips(fleets)
  const openName = opened ?? openShipName(view)
  const list = listedShips(view, fleets)
  const waitingRows = waiting
    .map(
      ({ ship }) =>
        `<div class="row hot${ship.needsCaptain.kind === 'failed' ? ' failed' : ''}" data-ship="${escapeHtml(ship.ship)}">${badge(ship)} ${escapeHtml(ship.title)} <span class="dim">${escapeHtml(ship.ship)}</span><br><span class="dim">${escapeHtml(ship.needsCaptain.reason)}</span></div>`,
    )
    .join('')
  const shipRows = list.map(entry => shipRow(entry, entry.ship.ship === openName, now, view.level === 'armada', jump, confirm, false, inline)).join('')

  return `${top}${startingBlock}<section class="hud-block needs-panel"><h3>needs captain (${waiting.length})</h3>${waitingRows || '<p class="dim">Nothing waits for you.</p>'}</section>
  <section class="hud-block ships-panel"><h3>ships</h3>${shipRows || '<p class="dim">No ships at sea.</p>'}</section>
  ${harbourSection(all, view, now, opened, jump, confirm, inline)}`
}
