import { CREW_SHARE, lifeStage, shipPhase, ZONE_NAME, ZONES } from './life.js'

export const LEVEL_SCALE = { armada: 2, fleet: 4, ship: 8 }
export const TWEEN_MS = 450
export const LABEL_COLUMN = 170
export const RIGHT_MARGIN = 70
export const FLEET_HEAD = 28
export const ROUTE_LINE = 20
export const ROUTE_ROW = 30
export const ROUTE_BEACON = 26
export const TOP = 64
export const EDGE = 16
export const COMPACT_PX = 640
export const COMPACT_LABEL_COLUMN = 100
export const COMPACT_RIGHT_MARGIN = 60
export const MIN_TAP = 40
export const LABEL_ROW = 18
export const CONVOY_HEAD = 24
export const CONVOY_GAP = 8

export function convoyOffsets(ships) {
  let extra = 0

  return ships.map((ship, k) => {
    const before = ships[k - 1]?.convoy
    if (before && before !== ship.convoy) extra += CONVOY_GAP
    if (ship.convoy && before !== ship.convoy) extra += CONVOY_HEAD

    return extra
  })
}

const convoyTail = ships => (ships.at(-1)?.convoy ? CONVOY_GAP : 0)

const DECK_ROWS = 13
const FACE_ROWS = 16

export const detailFor = scale => (scale >= 6 ? 'faces' : 'deck')
export const spriteRows = detail => (detail === 'faces' ? FACE_ROWS : DECK_ROWS)

export const WATER_GAP = 4
export const waterLineY = (rowY, detail, scale) => rowY + spriteRows(detail) * scale + WATER_GAP
export const floatTop = (lineY, rows, rowPx) => lineY - WATER_GAP - rows * rowPx

export const crewOf = ship => [...ship.mrs].reverse().find(mr => mr.crew.length > 0)?.crew ?? []
export const currentIndex = crew => crew.findIndex(member => member.state !== 'done')

export const stoneX = (index, count, left, right) => left + ((index + 1) / (count + 1)) * (right - left)

export function shipX(crew, left, right) {
  if (crew.length === 0) return left + 24
  const at = currentIndex(crew)

  return at < 0 ? right + 46 : stoneX(at, crew.length, left, right)
}

export const ROLE_CHAR_PX = 7.5
export function trackSegments(count, start, stop) {
  const pitch = (stop - start) / (count + 1)

  return Array.from({ length: count }, (_, k) => ({ k, x: stoneX(k, count, start, stop), w: pitch }))
}

export function currentLabel(crew, start, stop) {
  const at = currentIndex(crew)
  if (at < 0) return null
  const done = crew.filter(member => member.state === 'done').length

  return { x: stoneX(at, crew.length, start, stop), member: crew[at], text: `${crew[at].role} · ${done}/${crew.length}` }
}

export const shipLeft = (centre, width, left, right) => Math.max(left, Math.min(centre - width / 2, right + 36 - width))

export const crewRight = (left, right) => left + (right - left) * CREW_SHARE

export const SCOUT_SHARE = 0.15

export const scoutRight = (left, right) => left + (right - left) * SCOUT_SHARE

export const crewLeft = (left, right, band) => (band ? scoutRight(left, right) : left)

export const showScoutBand = (manual, anyScout) => manual ?? anyScout

export function laneHeadText(ships) {
  const scouts = ships.filter(ship => shipPhase(ship) === 'scouting').length

  return `${ships.length - scouts} ships${scouts ? ` · ${scouts} scout${scouts === 1 ? '' : 's'}` : ''}`
}

export function routeStrip(brief) {
  if (brief?.status !== 'ok' || brief.legs.length === 0) return null
  const current = brief.legs.findIndex(leg => leg.state === 'open')
  const marks = brief.legs.map((leg, i) => (leg.state === 'done' ? '●' : i === current ? '◉' : '○')).join('')

  return { marks, name: current < 0 ? 'arrived' : brief.legs[current].name }
}

const HEAD_LEFT = 12
const HEAD_GAP = 20
const CREW_LABEL_HALF = 42
const SCOUT_LABEL_HALF = 30

export function headRoom(left, right, band) {
  const crewCentre = (crewLeft(left, right, band) + crewRight(left, right)) / 2
  const firstLabel = band ? Math.min(crewCentre - CREW_LABEL_HALF, scoutX(left, right) - SCOUT_LABEL_HALF) : crewCentre - CREW_LABEL_HALF

  return Math.max(0, firstLabel - HEAD_GAP - HEAD_LEFT)
}

export const zoneEdge = (index, left, right) => crewRight(left, right) + (index / ZONES.length) * (right - crewRight(left, right))

export function shipPlaceX(ship, crew, left, right, band = false) {
  const zone = ZONES.indexOf(lifeStage(ship))
  if (zone >= 0) return (zoneEdge(zone, left, right) + zoneEdge(zone + 1, left, right)) / 2
  const start = crewLeft(left, right, band)
  const stop = crewRight(left, right)
  if (crew.length > 0 && currentIndex(crew) < 0) return stoneX(crew.length - 1, crew.length, start, stop)

  return shipX(crew, start, stop)
}

export const scoutX = (left, right) => (left + scoutRight(left, right)) / 2

export const placeX = (ship, crew, left, right, band = false) =>
  band && shipPhase(ship) === 'scouting' ? scoutX(left, right) : shipPlaceX(ship, crew, left, right, band)

export const isCompact = width => width < COMPACT_PX

const ZONE_SHORT = { in_review: 'review', merged: 'merged', released: 'released', testing: 'testing' }
const LABEL_GAP = 6

export function placeRows(items, maxRows) {
  const ends = []

  return items.map(item => {
    const width = item.text.length * ROLE_CHAR_PX
    const from = item.x - width / 2
    let row = ends.findIndex(end => from >= end + LABEL_GAP)
    if (row < 0) row = ends.length < maxRows ? ends.length : ends.indexOf(Math.min(...ends))
    ends[row] = item.x + width / 2

    return { ...item, row, width }
  })
}

export function laneLabels(left, right, band, compact) {
  const start = crewLeft(left, right, band)
  const stop = crewRight(left, right)
  const names = compact ? ZONE_SHORT : ZONE_NAME
  const items = [
    ...(band ? [{ text: compact ? 'scout' : 'scouting', x: scoutX(left, right) }] : []),
    { text: compact ? 'crew' : 'crew at work', x: start + (stop - start) / 2 },
    ...ZONES.map((zone, j) => ({ text: names[zone], x: (zoneEdge(j, left, right) + zoneEdge(j + 1, left, right)) / 2 })),
  ]
  const placed = placeRows(items, compact ? 6 : 1)

  return { items: placed, rows: Math.max(...placed.map(item => item.row)) + 1 }
}

export const rowShown = (view, fleet, focus) => view.level === 'fleet' && fleet === focus && Boolean(routeStrip(fleet.brief))

export const headFor = (metrics, fleet, row = false) => metrics.head + (!metrics.compact && routeStrip(fleet.brief) ? ROUTE_LINE : 0) + (row ? ROUTE_ROW + ROUTE_BEACON : 0)

const WIDE = { compact: false, labelColumn: LABEL_COLUMN, rightMargin: RIGHT_MARGIN, head: FLEET_HEAD, tintTop: 24, labelTop: 6, bottomPad: 0 }

export function metricsFor({ w, band = false }) {
  if (!isCompact(w)) return WIDE
  const rows = laneLabels(COMPACT_LABEL_COLUMN, w - COMPACT_RIGHT_MARGIN, band, true).rows
  const labelTop = 44

  return { compact: true, labelColumn: COMPACT_LABEL_COLUMN, rightMargin: COMPACT_RIGHT_MARGIN, head: labelTop + rows * LABEL_ROW + 4, tintTop: labelTop - 2, labelTop, bottomPad: 64 }
}

export function padHit(hit, min = MIN_TAP) {
  const dx = Math.max(0, (min - hit.w) / 2)
  const dy = Math.max(0, (min - hit.h) / 2)

  return { ...hit, x: hit.x - dx, y: hit.y - dy, w: hit.w + 2 * dx, h: hit.h + 2 * dy }
}

export const initialView = fleets => ({ level: 'armada', cursor: fleets[0]?.id ?? null })

export const fleetOfShip = (fleets, name) => fleets.find(f => f.ships.some(s => s.ship === name))

export const fleetEntry = (view, fleets) => (view.level === 'fleet' ? (fleetOfShip(fleets, view.cursor)?.id ?? null) : null)

export function focusFleet(view, fleets) {
  return view.level === 'armada' ? fleets.find(f => f.id === view.cursor) : fleetOfShip(fleets, view.cursor)
}

export const toArmada = (view, fleets) => ({ level: 'armada', cursor: focusFleet(view, fleets)?.id ?? fleets[0]?.id ?? null })

export function toFleet(view, fleets, fleetId) {
  const fleet = fleets.find(f => f.id === fleetId)
  if (!fleet) return view
  const keep = view.level !== 'armada' && fleet.ships.some(s => s.ship === view.cursor)

  return { level: 'fleet', cursor: keep ? view.cursor : fleet.ships[0].ship }
}

export const toShip = name => ({ level: 'ship', cursor: name })

export function zoomIn(view, fleets) {
  if (view.level === 'armada') return toFleet(view, fleets, view.cursor)
  if (view.level === 'fleet') return toShip(view.cursor)

  return view
}

export function zoomOut(view, fleets) {
  if (view.level === 'ship') return { level: 'fleet', cursor: view.cursor }
  if (view.level === 'fleet') return toArmada(view, fleets)

  return view
}

export function move(view, fleets, step) {
  const ids = view.level === 'armada' ? fleets.map(f => f.id) : (focusFleet(view, fleets)?.ships.map(s => s.ship) ?? [])
  if (ids.length === 0) return view
  const at = ids.indexOf(view.cursor)
  const next = ids[(at + step + ids.length) % ids.length]

  return { level: view.level, cursor: next }
}

export function reconcile(view, fleets) {
  if (view.level === 'armada') {
    return fleets.some(f => f.id === view.cursor) ? view : { level: 'armada', cursor: fleets[0]?.id ?? null }
  }

  return fleetOfShip(fleets, view.cursor) ? view : { level: 'armada', cursor: fleets[0]?.id ?? null }
}

export const afterDock = (dockedFleetId, fleets) =>
  fleets.some(f => f.id === dockedFleetId) ? toFleet(initialView(fleets), fleets, dockedFleetId) : initialView(fleets)

export const shapeKey = fleets => fleets.map(f => `${f.id}:${f.ships.map(s => s.ship).join(',')}`).join('|')

export function layoutFor(view, fleets, size) {
  const scale = LEVEL_SCALE[view.level]
  const detail = detailFor(scale)
  const focus = focusFleet(view, fleets)
  const focusIndex = fleets.indexOf(focus)
  const rowHeight = spriteRows(detail) * scale + (view.level === 'armada' ? 22 : 40)
  const metrics = metricsFor(size)
  const out = { scale, lanes: {}, ships: {} }
  const shiftable = { lanes: [], ships: [] }
  let target = null
  let y = TOP

  fleets.forEach((fleet, index) => {
    const head = headFor(metrics, fleet, rowShown(view, fleet, focus))
    if (view.level !== 'armada' && fleet !== focus) {
      const hiddenY = index < focusIndex ? -260 : (metrics.compact ? Math.max(size.h, y) : size.h) + 60
      out.lanes[fleet.id] = { y: hiddenY, h: head + fleet.ships.length * rowHeight, a: 0 }
      fleet.ships.forEach((ship, i) => {
        out.ships[ship.ship] = { y: hiddenY + head + i * rowHeight, a: 0 }
      })

      return
    }
    const shown = fleet.ships.filter(s => view.level !== 'ship' || s.ship === view.cursor)
    const offsets = view.level === 'ship' ? shown.map(() => 0) : convoyOffsets(shown)
    const extra = view.level === 'ship' ? 0 : (offsets.at(-1) ?? 0) + convoyTail(shown)
    const laneHeight = head + shown.length * rowHeight + extra + 8
    out.lanes[fleet.id] = { y, h: laneHeight, a: 1 }
    shiftable.lanes.push(fleet.id)
    shiftable.ships.push(...fleet.ships.map(s => s.ship))
    fleet.ships.forEach(ship => {
      const k = shown.indexOf(ship)
      out.ships[ship.ship] = k < 0 ? { y: y + head, a: 0 } : { y: y + head + k * rowHeight + offsets[k], a: 1 }
    })
    if (view.level === 'armada' && fleet.id === view.cursor) target = { top: y, bottom: y + laneHeight }
    if (view.level !== 'armada' && out.ships[view.cursor]?.a === 1) {
      const top = out.ships[view.cursor].y - 4
      target = { top, bottom: top + spriteRows(detail) * scale + (scale >= 3 ? 34 : 16) }
    }
    y += laneHeight + 8
  })

  const shift = target && !metrics.compact ? scrollShift(target, size.h) : 0
  if (shift !== 0) {
    shiftable.lanes.forEach(id => (out.lanes[id].y -= shift))
    shiftable.ships.forEach(name => (out.ships[name].y -= shift))
  }

  return { ...out, rowHeight, bottom: y + metrics.bottomPad, cursorBox: target && { top: target.top - shift, height: target.bottom - target.top } }
}

export function scrollShift(target, height) {
  let shift = Math.max(0, target.bottom - (height - EDGE))
  if (target.top - shift < TOP - 8) shift = target.top - (TOP - 8)

  return Math.max(0, shift)
}

export const lerp = (a, b, t) => a + (b - a) * t

const mixEntries = (from, to, t) =>
  Object.fromEntries(
    Object.entries(to).map(([key, value]) => {
      const start = from[key] ?? value

      return [key, Object.fromEntries(Object.keys(value).map(k => [k, lerp(start[k], value[k], t)]))]
    }),
  )

export const mixLayout = (from, to, t) => ({
  ...to,
  scale: lerp(from.scale, to.scale, t),
  lanes: mixEntries(from.lanes, to.lanes, t),
  ships: mixEntries(from.ships, to.ships, t),
})

export const easeOut = t => 1 - (1 - t) ** 3
