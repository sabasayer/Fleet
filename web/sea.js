import { anchorGrid, beaconGrid, blit, boatGrid, flagColor, hash, memberColor, shipGrid, snap, WOOD } from './art.js'
import { activeLeg, routeRowHtml } from './legfilter.js'
import { CONVOY_HEAD, headFor, ROUTE_ROW, rowShown, crewLeft, crewOf, crewRight, detailFor, easeOut, focusFleet, floatTop, headRoom, laneHeadText, laneLabels, LABEL_ROW, layoutFor, lerp, metricsFor, mixLayout, padHit, placeX, routeStrip, scoutRight, shapeKey, shipLeft, trackSegments, currentLabel, TOP, TWEEN_MS, waterLineY, zoneEdge } from './layout.js'
import { theme } from './theme.js'
import { lifeState, LIFE_COLOR, LIFE_SHORT, shipPhase, ZONES } from './life.js'

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

function calmLane(ctx, dpr, frame, x, y, w, h, shade) {
  ctx.fillStyle = (shade ? theme.calm1 : theme.calm0)
  ctx.fillRect(Math.round(x * dpr), Math.round(y * dpr), Math.round(w * dpr), Math.round(h * dpr))
  ctx.fillStyle = theme.wave
  for (let r = 0; r * 22 < h - 10; r++) {
    for (let k = 0; k < w / 140; k++) {
      const wx = x + ((k * 140 + r * 53 + frame * 2 + (hash(`${Math.round(y)},${r}`) % 90)) % w)
      ctx.fillRect(Math.round(wx * dpr), Math.round((y + 10 + r * 22) * dpr), 12 * dpr, 2 * dpr)
    }
  }
}

const needsBadge = ship => (ship.needsCaptain ? `<span class="${ship.needsCaptain.kind === 'failed' ? 'fail' : 'needs'}">!</span>` : '')

const label = (x, y, html, extra = '') => `<div class="label" style="left:${x}px;top:${y}px;${extra}">${html}</div>`

function convoyGroups(fleet, layout) {
  const groups = new Map()
  for (const ship of fleet.ships) {
    const place = layout.ships[ship.ship]
    if (!ship.convoy || !place || place.a < 0.02) continue
    const group = groups.get(ship.convoy) ?? { convoy: ship.convoy, top: Infinity, bottom: -Infinity, a: 0, waiting: 0 }
    group.top = Math.min(group.top, place.y)
    group.bottom = Math.max(group.bottom, place.y)
    group.a = Math.max(group.a, place.a)
    if (ship.needsCaptain) group.waiting++
    groups.set(ship.convoy, group)
  }

  return [...groups.values()]
}

function admiralNote(convoy, admiralJump) {
  const result = admiralJump?.convoy === convoy ? admiralJump.result : null
  if (admiralJump?.convoy === convoy && admiralJump.busy) return ' <span class="dim">jumping…</span>'
  if (!result || result.status === 'focused' || result.status === 'resumed') return ''

  return ` <span class="jump-msg ${result.status === 'fallback' ? 'warn' : 'bad'}">${escapeHtml(result.command ? `${result.message} ${result.command}` : result.message)}</span>`
}

export function laneHeadHtml({ fleet, metrics, size, lane, left, right, band, alphaStyle, waiting }) {
  const strip = routeStrip(fleet.brief)
  const route = strip ? `<span class="dim head-route" data-testid="route-strip">${strip.marks} ${escapeHtml(strip.name)}</span>` : ''
  return `<div class="lane-head${metrics.compact ? ' compact' : strip ? ' routed' : ''}" data-fleet="${escapeHtml(fleet.id)}" style="top:${lane.y + (metrics.compact ? 2 : 5)}px;max-width:${metrics.compact ? size.w - 24 : headRoom(left, right, band)}px;${alphaStyle}">${strip && !metrics.compact ? '<div class="head-line">' : ''}<span class="head-name" style="color:color-mix(in srgb, ${escapeHtml(fleet.color)} var(--head-mix), #000)">▶ ${escapeHtml(fleet.name.toUpperCase())}</span><span class="dim head-count">${laneHeadText(fleet.ships)}</span>${strip && !metrics.compact ? '' : route}${waiting ? `<span class="needs">${waiting} need you</span>` : ''}${strip && !metrics.compact ? `</div>${route}` : ''}</div>`
}

const routeRowBox = (fleet, top, size, alphaStyle, legs) =>
  `<div class="route-box" style="top:${top}px;max-width:${size.w - 24}px;${alphaStyle}">${routeRowHtml(fleet, legs)}</div>`

// The leg filter hides every ship of the fleet: keep the route row to change the leg, and say why the sea is empty.
function emptyLegHtml(fleet, legs, size) {
  const top = TOP
  const name = fleet.brief.legs.find(leg => leg.id === activeLeg(fleet, legs))?.name
  const note = name ? `No ships match the leg filter: ${escapeHtml(name)}.` : 'No ships yet.'

  return `${routeRowBox(fleet, top, size, '', legs)}<div class="empty-note dim" data-testid="leg-empty" style="top:${top + ROUTE_ROW + 4}px">${note}</div>`
}

export function createSea(canvas, ui, scroller, world) {
  const ctx = canvas.getContext('2d')
  const tween = { key: '', from: null, to: null, cur: null, t0: 0 }
  let cursorBox = null
  let hits = []
  let scrolledFor = ''

  const layoutNow = (view, fleets, size) => {
    const key = `${JSON.stringify(view)}|${size.w}x${size.h}|${size.band}|${shapeKey(fleets)}`
    if (tween.key !== key) {
      tween.to = layoutFor(view, fleets, size)
      tween.from = tween.cur ?? tween.to
      tween.t0 = performance.now()
      tween.key = key
    }
    const t = Math.min(1, (performance.now() - tween.t0) / TWEEN_MS)
    tween.cur = t < 1 ? mixLayout(tween.from, tween.to, easeOut(t)) : tween.to

    return { layout: tween.cur, animating: t < 1 }
  }

  function draw({ fleets, view, frame, band = false, admiralJump = null, legs = {}, emptyFleet = null }) {
    const dpr = window.devicePixelRatio || 1
    const size = { w: scroller.clientWidth, h: scroller.clientHeight, band }
    const metrics = metricsFor(size)
    const { layout, animating } = layoutNow(view, fleets, size)
    world.style.height = metrics.compact ? `${Math.max(size.h, Math.ceil(layout.bottom))}px` : ''
    const viewKey = JSON.stringify(view)
    if (metrics.compact && viewKey !== scrolledFor) {
      const focus = focusFleet(view, fleets)
      // The lane head and the route row stay in the clear below the crumbs: the cursor scroll never passes them.
      const keep = rowShown(view, focus, focus) && tween.to.lanes[focus.id] ? Math.max(0, tween.to.lanes[focus.id].y - TOP + 8) : Infinity
      scroller.scrollTop = layout.cursorBox ? Math.max(0, Math.min(layout.cursorBox.top - TOP + 8, keep)) : 0
    }
    scrolledFor = viewKey
    const canvasSize = { w: canvas.clientWidth, h: canvas.clientHeight }
    const buffer = { w: Math.round(canvasSize.w * dpr), h: Math.round(canvasSize.h * dpr) }
    if (canvas.width !== buffer.w || canvas.height !== buffer.h) {
      canvas.width = buffer.w
      canvas.height = buffer.h
    }
    ctx.imageSmoothingEnabled = false
    ctx.globalAlpha = 1
    ctx.fillStyle = theme.bg
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    hits = []

    const scale = layout.scale
    const detail = detailFor(scale)
    const left = metrics.labelColumn
    const right = size.w - metrics.rightMargin
    const tintTop = metrics.tintTop
    const labelSet = laneLabels(left, right, band, metrics.compact)
    const opacity = a => `opacity:${a.toFixed(2)};`
    let html = ''
    const focus = focusFleet(view, fleets)

    fleets.forEach((fleet, li) => {
      const lane = layout.lanes[fleet.id]
      if (lane.a < 0.01 && (lane.y + lane.h < 0 || lane.y > canvasSize.h)) return
      const laneAlpha = Math.max(lane.a, 0.15)
      ctx.globalAlpha = laneAlpha
      calmLane(ctx, dpr, frame, 0, lane.y, right + 60, lane.h, li % 2)
      const stop = crewRight(left, right)
      const start = crewLeft(left, right, band)
      if (band) {
        const edge = scoutRight(left, right)
        ctx.fillStyle = theme.bandTint
        ctx.fillRect(Math.round(left * dpr), Math.round((lane.y + tintTop) * dpr), Math.round((edge - left) * dpr), Math.round((lane.h - tintTop) * dpr))
        ctx.fillStyle = theme.divider
        ctx.fillRect(Math.round(edge * dpr), Math.round((lane.y + tintTop) * dpr), dpr, Math.round((lane.h - tintTop) * dpr))
      }
      ctx.fillStyle = theme.zoneTint
      ctx.fillRect(Math.round(stop * dpr), Math.round((lane.y + tintTop) * dpr), Math.round((right - stop) * dpr), Math.round((lane.h - tintTop) * dpr))
      labelSet.items.forEach(item => {
        html += label(item.x, lane.y + metrics.labelTop + item.row * LABEL_ROW, `<span class="dim">${item.text}</span>`, `transform:translateX(-50%);${opacity(laneAlpha)}`)
      })
      ZONES.forEach((zone, j) => {
        const edge = zoneEdge(j, left, right)
        ctx.fillStyle = theme.divider
        ctx.fillRect(Math.round(edge * dpr), Math.round((lane.y + tintTop) * dpr), dpr, Math.round((lane.h - tintTop) * dpr))
      })
      ctx.fillStyle = WOOD
      ctx.fillRect(Math.round((right + 40) * dpr), Math.round(lane.y * dpr), 12 * dpr, Math.round(lane.h * dpr))

      const waiting = fleet.ships.filter(s => s.needsCaptain).length
      html += laneHeadHtml({ fleet, metrics, size, lane, left, right, band, alphaStyle: opacity(laneAlpha), waiting })

      if (rowShown(view, fleet, focus)) html += routeRowBox(fleet, lane.y + headFor(metrics, fleet), size, opacity(laneAlpha), legs)

      fleet.ships.forEach(ship => {
        const place = layout.ships[ship.ship]
        const life = lifeState(ship)
        const alpha = place.a * laneAlpha * (life === 'abandoned' ? 0.6 : life === 'paused' ? 0.75 : 1)
        if (alpha < 0.02) return
        ctx.globalAlpha = alpha
        const crew = crewOf(ship)
        const scouting = shipPhase(ship) === 'scouting'
        const grid = scouting ? boatGrid(frame, flagColor(ship, fleet.color)) : shipGrid(crew, flagColor(ship, fleet.color), frame, detail, life)
        const rowY = place.y
        const lineY = waterLineY(rowY, detail, scale)
        const rowPx = snap(scale, dpr)
        const top = scouting ? floatTop(lineY, grid.length, rowPx) : rowY

        ctx.fillStyle = theme.stoneLine
        ctx.fillRect(Math.round(left * dpr), Math.round(lineY * dpr), Math.round((right + 40 - left) * dpr), dpr)
        trackSegments(crew.length, start, stop).forEach(({ k, x, w }) => {
          const height = 4 + scale
          ctx.fillStyle = memberColor(crew[k])
          ctx.fillRect(Math.round((x - w / 2 + 1) * dpr), Math.round((lineY - height / 2) * dpr), Math.max(1, Math.round((w - 2) * dpr)), Math.round(height * dpr))
        })
        const current = scale >= 3 ? currentLabel(crew, start, stop) : null
        if (current) html += label(current.x, lineY + 8, `<span style="color:${memberColor(current.member)}">${escapeHtml(current.text)}</span>`, `transform:translateX(-50%);${opacity(alpha)}`)

        const cx = placeX(ship, crew, left, right, band)
        const sx = shipLeft(cx, grid[0].length * rowPx, left, right)
        const working = life === 'sailing' && crew.some(m => m.state === 'running' && !m.stale)
        const sy = top + (working && frame % 2 ? rowPx / 2 : 0)
        blit(ctx, grid, sx, sy, scale, dpr)
        if (life === 'paused') blit(ctx, anchorGrid(), sx + grid[0].length * rowPx + 2, top + grid.length * rowPx - 5 * snap(Math.max(2, scale / 2), dpr), Math.max(2, scale / 2), dpr)
        if (ship.needsCaptain) {
          const bangScale = Math.max(3, scale / 2)
          const color = ship.needsCaptain.kind === 'failed' ? theme.beaconFail : theme.gold
          if (frame % 4 < 3) blit(ctx, beaconGrid(color), cx - 2.5 * snap(bangScale, dpr), sy - (8 + (frame % 2)) * snap(bangScale, dpr), bangScale, dpr)
        }
        if (place.a > 0.5) {
          const hit = { x: sx, y: sy, w: grid[0].length * rowPx, h: grid.length * rowPx + 10, ship: ship.ship }
          hits.push(metrics.compact ? padHit(hit) : hit)
        }
        const armada = view.level === 'armada'
        const tag = LIFE_SHORT[life] ? `<span style="color:${LIFE_COLOR[life]};font-size:12px">${LIFE_SHORT[life]}</span>` : ''
        const id = armada ? '' : `<div class="dim ship-id">${escapeHtml(ship.ship)}</div>`
        html += label(left - 6, rowY + 2, `${id}<div class="clamp" style="-webkit-line-clamp:${armada && !metrics.compact ? 1 : 2}">${needsBadge(ship)} ${escapeHtml(ship.title)}${armada && tag ? ` ${tag}` : ''}</div>${armada ? '' : tag}`, `text-align:right;transform:translateX(-100%);max-width:${metrics.labelColumn - 10}px;${opacity(alpha)}`)
      })

      if (view.level !== 'ship') {
        convoyGroups(fleet, layout).forEach(group => {
          const alpha = group.a * laneAlpha
          const top = group.top - CONVOY_HEAD + 2
          const bottom = group.bottom + layout.rowHeight - 4
          ctx.globalAlpha = alpha
          ctx.strokeStyle = fleet.color
          ctx.lineWidth = 2 * dpr
          ctx.setLineDash([6 * dpr, 4 * dpr])
          ctx.strokeRect(Math.round(8 * dpr), Math.round(top * dpr), Math.round((right + 48) * dpr), Math.round((bottom - top) * dpr))
          ctx.setLineDash([])
          const admiral = fleet.admirals?.find(a => a.convoy === group.convoy)
          const flagScale = 1.5
          const flag = shipGrid([], fleet.color, frame, 'deck', 'sailing')
          const flagX = 16
          blit(ctx, flag, flagX, top - 9, flagScale, dpr)
          const textX = flagX + flag[0].length * snap(flagScale, dpr) + 6
          const name = `<b>${admiral ? 'ADMIRAL' : 'CONVOY'}</b> · ${escapeHtml(group.convoy)}`
          const waiting = group.waiting ? ` <span class="needs">${group.waiting} need you</span>` : ''
          const attrs = admiral ? ` data-admiral="${escapeHtml(group.convoy)}" title="Jump to the admiral"` : ''
          html += `<div class="convoy-head${admiral ? ' jumpable' : ''}"${attrs} style="left:${textX}px;top:${top - 9}px;color:color-mix(in srgb, ${escapeHtml(fleet.color)} var(--head-mix), #000);${opacity(alpha)}">${name}${waiting}${admiral ? admiralNote(group.convoy, admiralJump) : ''}</div>`
        })
      }
    })
    ctx.globalAlpha = 1
    if (emptyFleet) html += emptyLegHtml(emptyFleet, legs, size)

    const box = view.level === 'ship' ? null : layout.cursorBox
    if (box) {
      cursorBox = cursorBox ? { top: lerp(cursorBox.top, box.top, 0.3), height: lerp(cursorBox.height, box.height, 0.3) } : box
      const settled = Math.abs(cursorBox.top - box.top) + Math.abs(cursorBox.height - box.height) < 0.5
      if (settled) cursorBox = box
      ctx.strokeStyle = theme.cursor
      ctx.lineWidth = 2 * dpr
      ctx.strokeRect(4 * dpr, Math.round(cursorBox.top * dpr), Math.round((right + 52) * dpr), Math.round(cursorBox.height * dpr))
      if (!settled) return { html, animating: true }
    } else cursorBox = null

    return { html, animating }
  }

  const hitAt = (x, y) => [...hits].reverse().find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h)?.ship

  return { draw, hitAt }
}
