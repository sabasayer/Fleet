import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { startServer } from '../src/server.ts'
import { readState } from '../src/state.ts'

const GOOD = `---
name: Example game
summary: "One line: what it is."
destination: 'Somewhere nice'
draft: true
legs:
  - id: toy1
    name: "Toy 1: core loop"
    state: done
    question: Is the core loop fun?
    exit: Soft pass after 6 playtests
  - id: playtest
    name: Outside playtest
    state: open
    question: Does a new player ask for another go?
    exit: One session with a new player
  - id: polish
    name: Polish
    state: open
    question: Does it feel finished?
    exit: Ship it
---

## Context

Free prose. Fleet never reads it.
`

const write = (path: string, text: string) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

type Setup = { fleet?: object; repoFile?: string; ships?: Record<string, object>; files?: Record<string, string> }

function setup({ fleet, repoFile, ships = {}, files = {} }: Setup) {
  const tmp = mkdtempSync(join(tmpdir(), 'fleet-brief-'))
  const repo = join(tmp, 'repo')
  const env = { CREW_BOARD_ROOT: join(tmp, 'crew'), CREW_FLEET_HOME: join(tmp, 'home') }
  mkdirSync(repo, { recursive: true })
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: { repos: [repo], ...fleet } }))
  if (repoFile !== undefined) write(join(repo, 'FLEET.md'), repoFile)
  for (const [rel, text] of Object.entries(files)) write(join(tmp, rel), text)
  for (const [name, extra] of Object.entries(ships)) {
    write(join(tmp, 'crew', name, 'ship.json'), JSON.stringify({
      version: 1, ship: name, title: 't', task: null, fleet: 'f', created: '2026-10-20T10:00:00Z', session: null, mrs: [], ...extra,
    }))
  }

  return { env, tmp }
}

const fleetOf = (env: NodeJS.ProcessEnv) => readState(env).fleets.find(f => f.id === 'f')!
const briefOf = (env: NodeJS.ProcessEnv) => fleetOf(env).brief
const shipOf = (env: NodeJS.ProcessEnv, name: string) => fleetOf(env).ships.find(s => s.ship === name)!

test('no FLEET.md gives status none and empty fields', () => {
  const { env } = setup({})
  assert.deepEqual(briefOf(env), { status: 'none', summary: '', destination: '', draft: false, legs: [], currentLeg: null })
})

test('a good file reads every field, quoted strings, boolean and the legs list', () => {
  const { env } = setup({ repoFile: GOOD })
  assert.deepEqual(briefOf(env), {
    status: 'ok',
    summary: 'One line: what it is.',
    destination: 'Somewhere nice',
    draft: true,
    legs: [
      { id: 'toy1', name: 'Toy 1: core loop', state: 'done', question: 'Is the core loop fun?', exit: 'Soft pass after 6 playtests' },
      { id: 'playtest', name: 'Outside playtest', state: 'open', question: 'Does a new player ask for another go?', exit: 'One session with a new player' },
      { id: 'polish', name: 'Polish', state: 'open', question: 'Does it feel finished?', exit: 'Ship it' },
    ],
    currentLeg: 'playtest',
  })
})

test('draft false and a missing draft both read false', () => {
  const withFalse = briefOf(setup({ repoFile: '---\ndraft: false\n---\n' }).env)
  assert.equal(withFalse.status, 'ok')
  assert.equal(withFalse.draft, false)
  const missing = briefOf(setup({ repoFile: '---\nsummary: s\n---\n' }).env)
  assert.equal(missing.status, 'ok')
  assert.equal(missing.draft, false)
})

test('CRLF line endings read the same', () => {
  const brief = briefOf(setup({ repoFile: GOOD.replace(/\n/g, '\r\n') }).env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.summary, 'One line: what it is.')
  assert.equal(brief.legs.length, 3)
  assert.equal(brief.currentLeg, 'playtest')
})

test('a legs list at column 0 reads, and keys after it still read', () => {
  const text = '---\nlegs:\n- id: a\n  state: done\n- id: b\n  state: open\nsummary: after\n---\n'
  const brief = briefOf(setup({ repoFile: text }).env)
  assert.equal(brief.status, 'ok')
  assert.deepEqual(brief.legs.map(l => l.id), ['a', 'b'])
  assert.equal(brief.currentLeg, 'b')
  assert.equal(brief.summary, 'after')
})

test('inline comments are cut from plain values, quoted values keep the #', () => {
  const text = '---\nsummary: plain # note\ndestination: "keep # this" # and drop this\nlegs:\n  - id: a # c\n    state: open # c\n---\n'
  const brief = briefOf(setup({ repoFile: text }).env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.summary, 'plain')
  assert.equal(brief.destination, 'keep # this')
  assert.equal(brief.legs[0].id, 'a')
  assert.equal(brief.currentLeg, 'a')
})

test('legs: [] is an empty list, any other same-line value is unreadable', () => {
  const empty = briefOf(setup({ repoFile: '---\nlegs: []\nsummary: s\n---\n' }).env)
  assert.equal(empty.status, 'ok')
  assert.deepEqual(empty.legs, [])
  assert.equal(empty.summary, 's')
  assert.equal(briefOf(setup({ repoFile: '---\nlegs: [a]\n---\n' }).env).status, 'unreadable')
})

test('a key with an empty value reads empty', () => {
  const brief = briefOf(setup({ repoFile: '---\nsummary:\ndestination: d\n---\n' }).env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.summary, '')
  assert.equal(brief.destination, 'd')
})

test('True and Open are read without regard to case', () => {
  const brief = briefOf(setup({ repoFile: '---\ndraft: True\nlegs:\n  - id: a\n    state: Done\n  - id: b\n    state: Open\n---\n' }).env)
  assert.equal(brief.draft, true)
  assert.equal(brief.legs[1].state, 'open')
  assert.equal(brief.currentLeg, 'b')
})

test('a missing optional field reads empty and the rest still reads', () => {
  const { env } = setup({ repoFile: '---\nsummary: Only a summary\n---\nprose\n' })
  assert.deepEqual(briefOf(env), { status: 'ok', summary: 'Only a summary', destination: '', draft: false, legs: [], currentLeg: null })
})

test('a file with no frontmatter at all is unreadable', () => {
  assert.equal(briefOf(setup({ repoFile: 'just prose, no frontmatter\n' }).env).status, 'unreadable')
})

test('a broken file is unreadable and readState does not throw', () => {
  for (const text of ['---\nlegs: [oops\n  - : :\n', '---\nsummary: never closed\n', '---\nlegs: notalist\n---\n', '---\nlegs:\n  - just a string\n---\n']) {
    const { env } = setup({ repoFile: text })
    const brief = briefOf(env)
    assert.equal(brief.status, 'unreadable', text)
    assert.deepEqual(brief.legs, [], text)
    assert.equal(brief.currentLeg, null, text)
  }
})

test('a directory where the file should be is unreadable', () => {
  const { env, tmp } = setup({})
  mkdirSync(join(tmp, 'repo', 'FLEET.md'))
  assert.equal(briefOf(env).status, 'unreadable')
})

test('a broken brief never breaks /api/state, other fleets and ships stay', async () => {
  const { env } = setup({ repoFile: '---\nlegs: [oops\n', ships: { 'A-1': { leg: 'x' } } })
  const server = await startServer({ port: 0, env })
  try {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/state`)
    assert.equal(res.status, 200)
    const body = await res.json() as { fleets: { id: string; brief: { status: string }; ships: { ship: string }[] }[] }
    const f = body.fleets.find(x => x.id === 'f')!
    assert.equal(f.brief.status, 'unreadable')
    assert.deepEqual(f.ships.map(s => s.ship), ['A-1'])
  } finally {
    await server.close()
  }
})

test('a good brief shows in /api/state', async () => {
  const { env } = setup({ repoFile: GOOD })
  const server = await startServer({ port: 0, env })
  try {
    const body = await (await fetch(`http://127.0.0.1:${server.port}/api/state`)).json() as { fleets: { id: string; brief: { status: string; currentLeg: string } }[] }
    const f = body.fleets.find(x => x.id === 'f')!
    assert.equal(f.brief.status, 'ok')
    assert.equal(f.brief.currentLeg, 'playtest')
  } finally {
    await server.close()
  }
})

test('every leg done: no current leg', () => {
  const text = '---\nlegs:\n  - id: a\n    name: A\n    state: done\n    question: q\n    exit: e\n  - id: b\n    name: B\n    state: done\n    question: q\n    exit: e\n---\n'
  const brief = briefOf(setup({ repoFile: text }).env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.legs.length, 2)
  assert.equal(brief.currentLeg, null)
})

test('a leg missing optional keys still reads', () => {
  const brief = briefOf(setup({ repoFile: '---\nlegs:\n  - id: a\n    state: open\n---\n' }).env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.currentLeg, 'a')
  assert.equal(brief.legs[0].id, 'a')
})

test('ships: known leg is routed, unknown leg is not, no leg is null and not routed', () => {
  const { env } = setup({
    repoFile: GOOD,
    ships: { 'KNOWN-1': { leg: 'playtest' }, 'LOST-1': { leg: 'renamed-away' }, 'NONE-1': {} },
  })
  const known = shipOf(env, 'KNOWN-1')
  assert.equal(known.leg, 'playtest')
  assert.equal(known.routed, true)
  const lost = shipOf(env, 'LOST-1')
  assert.equal(lost.leg, 'renamed-away')
  assert.equal(lost.routed, false)
  const none = shipOf(env, 'NONE-1')
  assert.equal(none.leg, null)
  assert.equal(none.routed, false)
})

test('a done leg still counts as a route leg for routed', () => {
  assert.equal(shipOf(setup({ repoFile: GOOD, ships: { 'OLD-1': { leg: 'toy1' } } }).env, 'OLD-1').routed, true)
})

test('a ship with a leg in a fleet with no brief is not routed', () => {
  const { env } = setup({ ships: { 'S-1': { leg: 'playtest' } } })
  const ship = shipOf(env, 'S-1')
  assert.equal(ship.leg, 'playtest')
  assert.equal(ship.routed, false)
})

test('a ship in a fleet with an unreadable brief is not routed', () => {
  const { env } = setup({ repoFile: '---\nlegs: [oops\n', ships: { 'S-1': { leg: 'playtest' } } })
  assert.equal(shipOf(env, 'S-1').routed, false)
})

test('brief path in fleets.json wins over repos[0] FLEET.md', () => {
  const { env, tmp } = setup({ repoFile: GOOD, files: { 'elsewhere/brief.md': '---\nsummary: From the path\n---\n' } })
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: { repos: [join(tmp, 'repo')], brief: join(tmp, 'elsewhere', 'brief.md') } }))
  const brief = briefOf(env)
  assert.equal(brief.status, 'ok')
  assert.equal(brief.summary, 'From the path')
})

test('a brief path that is missing gives none, it does not fall back to repos[0]', () => {
  const { env, tmp } = setup({ repoFile: GOOD })
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: { repos: [join(tmp, 'repo')], brief: join(tmp, 'nope.md') } }))
  assert.equal(briefOf(env).status, 'none')
})

test('brief path with ~/ expands to the home directory', () => {
  const { env, tmp } = setup({ files: { 'fakehome/b.md': '---\nsummary: Tilde\n---\n' } })
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: { brief: '~/b.md' } }))
  const old = process.env.HOME
  process.env.HOME = join(tmp, 'fakehome')
  try {
    assert.equal(briefOf(env).summary, 'Tilde')
  } finally {
    if (old === undefined) delete process.env.HOME
    else process.env.HOME = old
  }
})

test('fleet with no repos and no brief path is none', () => {
  const { env, tmp } = setup({})
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: {} }))
  assert.equal(briefOf(env).status, 'none')
})

test('only repos[0] is searched, not later repos', () => {
  const { env, tmp } = setup({})
  write(join(tmp, 'second', 'FLEET.md'), '---\nsummary: second\n---\n')
  write(join(tmp, 'home', 'fleets.json'), JSON.stringify({ f: { repos: [join(tmp, 'repo'), join(tmp, 'second')] } }))
  assert.equal(briefOf(env).status, 'none')
})
