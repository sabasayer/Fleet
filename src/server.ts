import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { createServer, type IncomingMessage, type Server } from 'node:http'

import { readShip, sendToShip } from './relay.ts'
import { realNewShipDeps, startNewShip, type NewShipDeps } from './newship.ts'
import { jump, realJumpDeps, type JumpDeps, type JumpResult, type JumpShip } from './jump.ts'
import { applyAction, isAction, isShipName, readStored, writeStored } from './life.ts'
import { consoleFeed } from './console.ts'
import { page } from './page.ts'
import { readBrief } from './brief.ts'
import { briefPath, fleetHome, readFleets, readState, turnedBackScout } from './state.ts'
import type { Watcher } from './watch.ts'

const HOST = '127.0.0.1'
const STARTING_TTL_MS = 30 * 60 * 1000
const MAX_LAUNCHED = 500

// A ship is known only by this name until crew writes its ship file. The admiral must still reach it after a restart.
function readLaunched(file: string) {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    return new Map(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return new Map<string, string>()
  }
}

type Starting = { ship: string; fleet: string; sessionId: string; startedAt: number }

const safeDecode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return ''
  }
}
const WEB = new URL('../web/', import.meta.url)
const MAX_BODY = 4096
const MAX_NEW_SHIP_BODY = 16384
const MAX_NEW_SHIP_WITH_IMAGES_BODY = 30 * 1024 * 1024

const readBody = (req: IncomingMessage, max = MAX_BODY) =>
  new Promise<string>((resolve, reject) => {
    let body = ''
    req.on('data', chunk => {
      body += chunk
      if (body.length > max) reject(new Error('too large'))
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })

const TOKEN_FORMAT = /^[0-9a-f]{48}$/

const loadToken = (home: string) => {
  const file = join(home, 'token')

  try {
    const saved = readFileSync(file, 'utf8').trim()

    if (TOKEN_FORMAT.test(saved)) {
      if ((statSync(file).mode & 0o777) !== 0o600) chmodSync(file, 0o600)

      return saved
    }
  } catch {}

  const fresh = randomBytes(24).toString('hex')

  mkdirSync(home, { recursive: true })
  writeFileSync(file, fresh, { mode: 0o600 })
  chmodSync(file, 0o600)

  return fresh
}

export type CrewOpen = (path: string) => Promise<void>

export const realCrewOpen: CrewOpen = path =>
  new Promise((resolve, reject) =>
    execFile('crew-open', [path], { timeout: 10000 }, error => {
      if (!error) return resolve()
      reject(new Error((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'crew-open was not found on PATH.' : 'crew-open failed.'))
    }),
  )

export type Running = { port: number; token: string; close: () => Promise<void> }

export async function startServer({ port, env = process.env, watcher, jumpDeps = realJumpDeps(env), newShipDeps = realNewShipDeps, clock = Date.now, crewOpen = realCrewOpen }: { port: number; env?: NodeJS.ProcessEnv; watcher?: Watcher; jumpDeps?: JumpDeps; newShipDeps?: NewShipDeps; clock?: () => number; crewOpen?: CrewOpen }): Promise<Running> {
  const token = loadToken(fleetHome(env))
  let own = new Set<string>()
  const jumping = new Map<string, Promise<JumpResult>>()
  let starting: Starting[] = []
  const launchedFile = join(fleetHome(env), 'launched.json')
  const launched = readLaunched(launchedFile)
  const remember = (ship: string, sessionId: string) => {
    launched.set(ship, sessionId)
    for (const name of [...launched.keys()].slice(0, -MAX_LAUNCHED)) launched.delete(name)
    mkdirSync(fleetHome(env), { recursive: true })
    writeFileSync(launchedFile, JSON.stringify(Object.fromEntries(launched)), { mode: 0o600 })
  }

  const sameOrigin = (req: IncomingMessage) => {
    const origin = req.headers.origin
    const host = req.headers.host

    return own.has(host ?? '') && (origin === undefined || origin === `http://${host}`)
  }

  const validToken = (req: IncomingMessage) => {
    const sent = Buffer.from(String(req.headers['x-fleet-token'] ?? ''))
    const want = Buffer.from(token)

    return sent.length === want.length && timingSafeEqual(sent, want)
  }

  const stateWithChecks = () => {
    const state = readState(env, clock())
    const seen = new Set(state.fleets.flatMap(f => f.ships.map(s => s.session?.id?.toLowerCase())))
    starting = starting.filter(e => state.now - e.startedAt < STARTING_TTL_MS && !seen.has(e.sessionId.toLowerCase()))
    const withStarting = { ...state, starting }
    if (!watcher) return withStarting
    for (const ship of state.fleets.flatMap(f => f.ships)) {
      const stateOf = (n: number) => ship.life.mrs.find(m => m.n === n)?.state
      ;(ship as any).checks = watcher.seen(ship.ship).filter(c => stateOf(c.n) === (c.kind === 'merge' ? 'in_review' : 'merged'))
    }

    return withStarting
  }

  const shipAction = (body: string, send: (status: number, type: string, body: string) => void) => {
    let input: any
    try {
      input = JSON.parse(body)
    } catch {
      return send(400, 'text/plain', 'bad json')
    }
    if (!isShipName(input?.ship) || !isAction(input?.action)) return send(400, 'text/plain', 'bad ship or action')
    const ship = readState(env).fleets.flatMap(f => f.ships).find(s => s.ship === input.ship)
    if (!ship) return send(404, 'text/plain', 'unknown ship')
    const home = fleetHome(env)
    try {
      writeStored(home, ship.ship, applyAction(ship.mrs, readStored(home, ship.ship), input.action, new Date().toISOString(), turnedBackScout(ship)))
    } catch (error) {
      return send(409, 'text/plain', (error as Error).message)
    }
    if (input.action === 'mark_merged') void watcher?.backfill(ship.ship).catch(() => undefined)
    const life = readState(env).fleets.flatMap(f => f.ships).find(s => s.ship === ship.ship)?.life

    send(200, 'application/json', JSON.stringify({ ok: true, life }))
  }

  const server: Server = createServer((req, res) => {
    const send = (status: number, type: string, body: string) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
      res.end(body)
    }
    const url = new URL(req.url ?? '/', `http://${HOST}`)

    if (!sameOrigin(req)) return send(403, 'text/plain', 'forbidden')

    if (req.method === 'GET' && url.pathname === '/') return send(200, 'text/html; charset=utf-8', page(token))
    const asset = req.method === 'GET' ? /^\/web\/([a-z]+\.js)$/.exec(url.pathname)?.[1] : undefined
    if (asset) {
      try {
        return send(200, 'text/javascript; charset=utf-8', readFileSync(new URL(asset, WEB), 'utf8'))
      } catch {
        return send(404, 'text/plain', 'not found')
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/state') return send(200, 'application/json', JSON.stringify(stateWithChecks()))
    if (req.method === 'GET' && url.pathname === '/console.json') return send(200, 'application/json', JSON.stringify(consoleFeed(readState(env, clock()))))
    if (req.method === 'POST') {
      if (!validToken(req)) return send(403, 'text/plain', 'forbidden')
      if (url.pathname === '/api/ping') return send(200, 'application/json', '{"ok":true}')
      const brief = /^\/api\/fleets\/([^/]+)\/brief\/open$/.exec(url.pathname)
      if (brief) {
        req.resume()
        const id = safeDecode(brief[1])
        if (!readState(env).fleets.some(f => f.id === id)) return send(404, 'text/plain', 'not found')
        const path = briefPath(readFleets(fleetHome(env))[id] ?? {})
        if (!path || readBrief(path).status !== 'ok') return send(409, 'text/plain', 'no readable brief')
        crewOpen(path).then(
          () => send(200, 'application/json', '{"ok":true}'),
          error => send(500, 'application/json', JSON.stringify({ status: 'error', message: (error as Error).message || 'crew-open failed.' })),
        )

        return
      }
      if (url.pathname === '/api/ship') {
        readBody(req).then(
          body => shipAction(body, send),
          () => send(400, 'text/plain', 'bad request'),
        )

        return
      }
      if (url.pathname === '/api/ships/new') {
        readBody(req, MAX_NEW_SHIP_WITH_IMAGES_BODY).then(
          body => {
            let input: unknown
            try {
              input = JSON.parse(body)
            } catch {
              return send(400, 'text/plain', 'bad json')
            }
            startNewShip(input, readState(env).fleets, jumpDeps, newShipDeps).then(
              result => {
                if (result.status === 'started') remember(result.ship, result.sessionId.toLowerCase())
                if (result.status === 'started' && result.start !== 'admiral') starting.push({ ship: result.ship, fleet: result.fleet, sessionId: result.sessionId, startedAt: clock() })
                send(200, 'application/json', JSON.stringify(result))
              },
              () => send(500, 'application/json', JSON.stringify({ status: 'error', message: 'start failed' })),
            )
          },
          () => send(400, 'text/plain', 'bad request'),
        )

        return
      }
      const relay = /^\/api\/ships\/([^/]+)\/(send|read)$/.exec(url.pathname)
      if (relay) {
        const name = safeDecode(relay[1])
        const ships = readState(env).fleets.flatMap(fleet => fleet.ships)
        const launchedId = launched.get(name)
        const ship = ships.find(s => s.ship === name) ?? (launchedId ? ships.find(s => s.session?.id?.toLowerCase() === launchedId) : undefined)
        const sessionId = ship?.session?.id ?? launchedId ?? null
        if (!sessionId && !ship) return send(404, 'text/plain', 'not found')
        const target = { sessionId, worktrees: ship?.mrs.map(mr => mr.worktree) ?? [] }
        readBody(req, MAX_NEW_SHIP_BODY).then(
          body => {
            let input: any
            try {
              input = JSON.parse(body || '{}')
            } catch {
              return send(400, 'text/plain', 'bad json')
            }
            const result = relay[2] === 'send' ? sendToShip(target, input?.text, jumpDeps) : readShip(target, input?.lines, jumpDeps)
            result.then(
              r => send(200, 'application/json', JSON.stringify(r)),
              () => send(500, 'application/json', JSON.stringify({ status: 'error', message: 'relay failed' })),
            )
          },
          () => send(400, 'text/plain', 'bad request'),
        )

        return
      }
      const target = /^\/api\/(ships|admirals)\/([^/]+)\/jump$/.exec(url.pathname)
      if (target) {
        const name = safeDecode(target[2])
        const fleets = readState(env).fleets
        let jumpShip: JumpShip | undefined
        if (target[1] === 'ships') {
          const entry = fleets.flatMap(fleet => fleet.ships.map(ship => ({ fleet, ship }))).find(e => e.ship.ship === name)
          if (entry) jumpShip = { name, fleetName: entry.fleet.name, sessionId: entry.ship.session?.id ?? null, agent: entry.ship.session?.agent ?? 'claude', worktrees: entry.ship.mrs.map(mr => mr.worktree) }
        } else {
          const entry = fleets.flatMap(fleet => fleet.admirals.map(admiral => ({ fleet, admiral }))).find(e => e.admiral.convoy === name)
          if (entry) jumpShip = { name: `admiral-${name}`, fleetName: entry.fleet.name, sessionId: entry.admiral.session?.id ?? null, agent: 'claude', worktrees: [entry.admiral.folder] }
        }
        if (!jumpShip) return send(404, 'text/plain', 'not found')
        const key = `${target[1]}/${name}`
        const running = jumping.get(key) ?? jump(jumpShip, jumpDeps)
        jumping.set(key, running)
        running.then(
          result => send(200, 'application/json', JSON.stringify(result)),
          () => send(500, 'application/json', JSON.stringify({ status: 'error', message: 'jump failed' })),
        ).finally(() => jumping.delete(key))
        return
      }
    }
    send(404, 'text/plain', 'not found')
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, HOST, resolve)
  })
  const actual = (server.address() as { port: number }).port
  own = new Set([`${HOST}:${actual}`, `localhost:${actual}`])

  return { port: actual, token, close: () => new Promise(resolve => (server.close(() => resolve()), server.closeAllConnections())) }
}
