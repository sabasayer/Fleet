import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

import { defaultClient, herdrVerdict, shellQuote, startInWorkspace, type Agent, type JumpDeps } from './jump.ts'
import { isShipName } from './life.ts'
import { fleetHome, type Fleet } from './state.ts'

const run = promisify(execFile)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/
const CONTROL_BUT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/
export const LIMITS = { fleet: 60, task: 4000, folder: 1000 }

export type NewShipDeps = {
  repoRoot: (path: string) => Promise<string | null>
  holdsRepos: (path: string) => boolean
  uuid: () => string
  saveImage: (sessionId: string, name: string, data: Buffer) => string
  createCursorChat: (folder: string) => Promise<string | null>
}
export type NewShipResult =
  | { status: 'started'; message: string; ship: string; sessionId: string; fleet: string; folder: string; start: StartAs }
  | { status: 'fallback'; message: string; command: string; ship: string; sessionId: string; fleet: string; folder: string; start: StartAs }
  | { status: 'unsupported'; message: string; command: string | null }
  | { status: 'error'; message: string }

export const realNewShipDeps: NewShipDeps = {
  uuid: () => randomUUID(),
  createCursorChat: async folder => {
    try {
      const id = (await run('cursor-agent', ['create-chat'], { cwd: folder, timeout: 30000 })).stdout.trim().split('\n').pop() ?? ''

      return UUID.test(id) ? id : null
    } catch {
      return null
    }
  },
  saveImage: (sessionId, name, data) => {
    const folder = join(fleetHome(process.env), 'images', sessionId)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    const path = join(folder, name)
    writeFileSync(path, data, { mode: 0o600 })

    return path
  },
  holdsRepos: path => {
    try {
      return readdirSync(path, { withFileTypes: true }).some(entry => entry.isDirectory() && existsSync(join(path, entry.name, '.git')))
    } catch {
      return false
    }
  },
  repoRoot: async path => {
    const git = async (...args: string[]) => (await run('git', ['-C', path, ...args], { timeout: 10000 })).stdout.trim()
    try {
      const common = await git('rev-parse', '--path-format=absolute', '--git-common-dir')
      if (basename(common) === '.git') return dirname(common)

      return await git('rev-parse', '--show-toplevel')
    } catch {
      return null
    }
  },
}

type Text = { ok: true; value: string } | { ok: false; message: string }

function text(value: unknown, label: string, max: number, multiline = false): Text {
  if (typeof value !== 'string') return { ok: false, message: `${label} is missing.` }
  const trimmed = value.trim()
  if (!trimmed) return { ok: false, message: `${label} is empty.` }
  if ((multiline ? CONTROL_BUT_NEWLINE : CONTROL).test(value)) return { ok: false, message: `${label} has ${multiline ? '' : 'a line break or '}a control character.` }
  if (trimmed.length > max) return { ok: false, message: `${label} is longer than ${max} characters.` }

  return { ok: true, value: trimmed }
}

export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = { png: 'png', jpeg: 'jpg', gif: 'gif', webp: 'webp' }
const DATA_URL = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/

type Images = { ok: true; value: { ext: string; data: Buffer }[] } | { ok: false; message: string }

function images(value: unknown): Images {
  if (value === undefined) return { ok: true, value: [] }
  if (!Array.isArray(value)) return { ok: false, message: 'Images must be a list.' }
  if (value.length > MAX_IMAGES) return { ok: false, message: `Paste at most ${MAX_IMAGES} images.` }
  const parsed = []
  for (const url of value) {
    const match = typeof url === 'string' ? DATA_URL.exec(url) : null
    if (!match) return { ok: false, message: 'Images must be PNG, JPEG, GIF or WebP.' }
    const data = Buffer.from(match[2], 'base64')
    if (data.length > MAX_IMAGE_BYTES) return { ok: false, message: 'An image is larger than 5 MB.' }
    parsed.push({ ext: IMAGE_TYPES[match[1]], data })
  }

  return { ok: true, value: parsed }
}

const SLUG_MAX = 40

const slug = (task: string) => {
  const last = /^https?:\/\//i.test(task) ? (task.split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? '') : task

  return last
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '')
}

export function shipName(task: string, uuid: string, prefix = '') {
  const short = uuid.replaceAll('-', '').slice(0, 4)
  const fallback = `${prefix}new-${uuid.replaceAll('-', '').slice(0, 8)}`
  const slugged = slug(task)
  const base = `${prefix}${slugged}`.slice(0, SLUG_MAX).replace(/-+$/, '')
  const name = slugged ? `${base}-${short}` : fallback

  return isShipName(name) ? name : fallback
}

const withFleet = (task: string, fleet: string) => `${task}${task.includes('\n') ? '\n' : ' '}fleet: ${fleet}`
export const crewPrompt = (task: string, fleet: string) => `/crew ${withFleet(task, fleet)}`

export const scoutPrompt = (task: string, fleet: string) => `/scout ${withFleet(task, fleet)}`

export type StartAs = 'crew' | 'auto' | 'scout' | 'admiral'
const START_AS: StartAs[] = ['crew', 'auto', 'scout', 'admiral']

export function startAsOf(input: any): StartAs {
  if (START_AS.includes(input?.start)) return input.start
  return input?.scout === true ? 'scout' : 'crew'
}

const PREFIX: Record<StartAs, string> = { crew: '', auto: '', scout: 'scout-', admiral: 'admiral-' }

export function promptFor(start: StartAs, task: string, fleet: string, skipPermissions = false) {
  if (start === 'scout') return scoutPrompt(task, fleet)
  if (start === 'admiral') return `/admiral ${withFleet(skipPermissions ? `${task}\npermissions: skip` : task, fleet)}`
  if (start === 'auto') return crewPrompt(`${task}\nauto: plan`, fleet)

  return crewPrompt(task, fleet)
}

export const startArgv = (uuid: string, ship: string, prompt: string, skipPermissions = false) => [
  'claude',
  ...(skipPermissions ? ['--dangerously-skip-permissions'] : []),
  '--session-id',
  uuid,
  '-n',
  ship,
  prompt,
]

export const cursorArgv = (chatId: string, prompt: string, skipPermissions = false) => [
  'cursor-agent',
  ...(skipPermissions ? ['--force'] : []),
  '--trust',
  '--resume',
  chatId,
  prompt,
]

export const startCommand = (folder: string, argv: string[]) => `cd ${shellQuote(folder)} && ${argv.map((arg, i) => (i === 0 ? arg : shellQuote(arg))).join(' ')}`

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export async function startNewShip(input: any, fleets: Pick<Fleet, 'id' | 'name'>[], jumpDeps: JumpDeps, deps: NewShipDeps = realNewShipDeps): Promise<NewShipResult> {
  const fleetText = text(input?.fleet, 'Fleet', LIMITS.fleet)
  if (!fleetText.ok) return { status: 'error', message: fleetText.message }
  const taskText = text(input?.task, 'Task', LIMITS.task, true)
  if (!taskText.ok) return { status: 'error', message: taskText.message }
  const pasted = images(input?.images)
  if (!pasted.ok) return { status: 'error', message: pasted.message }
  const folderText = text(input?.folder, 'Repo folder', LIMITS.folder)
  if (!folderText.ok) return { status: 'error', message: folderText.message }
  if (!isAbsolute(folderText.value)) return { status: 'error', message: 'Repo folder must be an absolute path.' }
  if (!jumpDeps.isDir(folderText.value)) return { status: 'error', message: 'Repo folder does not exist.' }
  const folder = (await deps.repoRoot(folderText.value)) ?? (deps.holdsRepos(folderText.value) ? folderText.value : null)
  if (!folder) return { status: 'error', message: 'Repo folder is not a git repo and holds no git repos.' }

  const known = fleets.find(f => f.id === fleetText.value) ?? fleets.find(f => f.name === fleetText.value)
  const fleet = known?.id ?? fleetText.value
  const fleetName = known?.name ?? fleetText.value
  const agent: Agent | null = input?.agent === undefined || input.agent === 'claude' ? 'claude' : input.agent === 'cursor' ? 'cursor' : null
  if (!agent) return { status: 'error', message: 'Run in must be Claude or Cursor.' }
  const start = startAsOf(input)
  if (agent === 'cursor' && start === 'admiral') return { status: 'error', message: 'The admiral runs only in Claude.' }
  const sessionId = agent === 'cursor' ? await deps.createCursorChat(folder) : deps.uuid()
  if (!sessionId) return { status: 'error', message: 'cursor-agent could not make a chat. Check that it is installed and logged in.' }
  const quiet = input?.quiet === true
  const skipPermissions = input?.skipPermissions === true
  const ship = shipName(taskText.value, sessionId, PREFIX[start])
  const paths = pasted.value.map(({ ext, data }, i) => deps.saveImage(sessionId, `${i + 1}.${ext}`, data))
  const task = paths.length ? `${taskText.value}\nImages:\n${paths.map(path => `- ${path}`).join('\n')}` : taskText.value
  const prompt = promptFor(start, task, fleet, skipPermissions)
  const argv = agent === 'cursor' ? cursorArgv(sessionId, prompt, skipPermissions) : startArgv(sessionId, ship, prompt, skipPermissions)
  const command = startCommand(folder, argv)
  const moved = folder === folderText.value ? '' : ` Used the main checkout ${folder}.`
  const common = { ship, sessionId, fleet, folder, start }

  const { herdr, message: unsupportedMessage } = await herdrVerdict(jumpDeps)
  if (herdr === 'unsupported') return { status: 'unsupported', message: unsupportedMessage, command }
  const client = herdr === 'ok' ? await defaultClient(jumpDeps) : null
  if (!client) return { status: 'fallback', message: 'herdr did not answer. Run this command in a terminal.', command, ...common }

  try {
    await startInWorkspace(client, { name: ship, fleetName }, folder, argv, !quiet)
    if (!quiet) await jumpDeps.openGhostty()
  } catch (error) {
    return { status: 'error', message: `Could not start the ship in herdr: ${message(error)}` }
  }

  return { status: 'started', message: `Started ${ship} in the "${fleetName}" workspace.${moved}`, ...common }
}
