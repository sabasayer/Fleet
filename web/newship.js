import { serverError } from './actions.js'
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)

export const START_AS = [
  ['crew', 'Crew'],
  ['auto', 'Crew, auto plan'],
  ['scout', 'Scout first'],
  ['admiral', 'Admiral: one ship per repo'],
]

export const RUN_IN = [
  ['claude', 'Claude'],
  ['cursor', 'Cursor'],
]

export const START_HINT = {
  crew: 'Every gate waits for you.',
  auto: 'No spec or tests gate: write a task clear enough to be the plan. The captain test still waits for you.',
  scout: 'Look into it before any crew run.',
  admiral: 'Pick the folder that holds the repos. Name the repos or a rule in the task. The admiral asks you once, then starts one ship per repo.',
}

export const startHint = start => START_HINT[start] ?? START_HINT.crew

export const LIMITS = { fleet: 60, task: 4000, folder: 1000 }
export const WAIT_MS = 3 * 60 * 1000
export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

export const imagesHtml = images =>
  images
    .map((url, i) => `<span class="newship-image"><img src="${escapeHtml(url)}" alt="Pasted image ${i + 1}"><button type="button" data-remove-image="${i}" aria-label="Remove image ${i + 1}">×</button></span>`)
    .join('')

export function pastedImageFiles(items, have) {
  if ([...items].some(item => item.kind === 'string' && item.type === 'text/plain')) return { files: [], message: '' }
  const files = [...items].filter(item => item.kind === 'file' && IMAGE_TYPES.includes(item.type)).map(item => item.getAsFile())
  if (files.length === 0) return { files: [], message: '' }
  if (have + files.length > MAX_IMAGES) return { files: [], message: `Paste at most ${MAX_IMAGES} images.` }
  if (files.some(file => file.size > MAX_IMAGE_BYTES)) return { files: [], message: 'An image is larger than 5 MB.' }

  return { files, message: '' }
}

export const readAsDataUrl = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export function fleetChoices(fleets) {
  return fleets.map(f => ({ id: f.id, name: f.name }))
}

const matchingFleets = (fleets, typed) => {
  const wanted = String(typed ?? '').trim()

  return fleets.filter(f => f.id === wanted || f.name === wanted)
}

export function repoChoices(fleets, typed) {
  const match = matchingFleets(fleets, typed)
  const scope = match.length > 0 ? match : fleets
  const configured = scope.flatMap(f => (Array.isArray(f.repos) ? f.repos : []))
  const past = scope.flatMap(f => f.ships.flatMap(s => s.mrs.map(mr => (mr.repo?.startsWith('/') ? mr.repo : mr.worktree))))

  return [...new Set([...configured, ...past].filter(path => typeof path === 'string' && path.startsWith('/')))]
}

export function preselectedRepo(fleets, typed) {
  if (matchingFleets(fleets, typed).length === 0) return ''
  const choices = repoChoices(fleets, typed)

  return choices.length === 1 ? choices[0] : ''
}

export const optionsHtml = values => values.map(v => `<option value="${escapeHtml(v)}"></option>`).join('')

export const datalistHtml = (id, values) => `<datalist id="${id}">${optionsHtml(values)}</datalist>`

export function describeStart(result) {
  return result.message
}

export function newShipFormHtml({ fleets, form, busy, result }) {
  const kind = result && (result.status === 'error' || result.status === 'unsupported' ? 'bad' : result.status === 'fallback' ? 'warn' : 'good')
  const message = result ? `<p class="jump-msg ${kind}">${escapeHtml(describeStart(result))}</p>` : ''
  const command = result?.command
    ? `<pre class="jump-cmd">${escapeHtml(result.command)}</pre><button type="button" data-copy-new="${escapeHtml(result.command)}">${form.copied ? 'Copied' : 'Copy command'}</button>`
    : ''

  return `<form class="modal-box hud-block" id="newship-form" autocomplete="off">
    <h3>New ship</h3>
    <label>Fleet <span class="dim">(pick one or type a new name)</span>
      <input name="fleet" list="newship-fleets" required maxlength="${LIMITS.fleet}" value="${escapeHtml(form.fleet)}"></label>
    ${datalistHtml('newship-fleets', fleets.map(f => f.name))}
    <label>Repo folder <span class="dim">(pick one, or paste an absolute path. A folder that holds several repos works for a ship with several MRs)</span>
      <input name="folder" list="newship-repos" required maxlength="${LIMITS.folder}" value="${escapeHtml(form.folder)}"></label>
    ${datalistHtml('newship-repos', repoChoices(fleets, form.fleet))}
    <label>Task <span class="dim">(text or link, line breaks allowed. Paste up to ${MAX_IMAGES} images)</span>
      <textarea name="task" required maxlength="${LIMITS.task}" rows="6">${escapeHtml(form.task)}</textarea></label>
    <div class="newship-images" id="newship-images">${imagesHtml(form.images ?? [])}</div>
    <p class="jump-msg bad" id="newship-image-msg"${form.imageMessage ? '' : ' hidden'}>${escapeHtml(form.imageMessage ?? '')}</p>
    <label>Run in <select name="agent">${RUN_IN.map(([value, text]) => `<option value="${value}"${(form.agent ?? 'claude') === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>
    <label>Start as <select name="start">${START_AS.map(([value, text]) => `<option value="${value}"${form.start === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>
    <p class="dim" id="newship-hint">${escapeHtml(startHint(form.start))}</p>
    <label class="check"><input type="checkbox" name="skipPermissions"${form.skipPermissions ? ' checked' : ''}> Skip permission prompts <span class="dim">(starts claude with --dangerously-skip-permissions, or cursor-agent with --force. The session then runs every tool call without asking)</span></label>
    <div class="buttons"><button type="submit"${busy ? ' disabled' : ''}>${busy ? 'Starting…' : 'Start ship'}</button><button type="button" data-newship-close>Close</button></div>
    ${message}${command}
  </form>`
}

export function startingHtml(starting, now) {
  if (starting.length === 0) return ''
  const lines = starting.map(entry =>
    now - entry.startedAt >= WAIT_MS
      ? `<p class="jump-msg warn">${escapeHtml(entry.ship)}: not seen yet. Jump back to check.</p>`
      : `<p class="dim">starting ${escapeHtml(entry.ship)}…</p>`,
  )

  return `<section class="hud-block starting-panel"><h3>new ships</h3>${lines.join('')}</section>`
}

export async function requestNewShip(form, token, doFetch = fetch) {
  try {
    const res = await doFetch('/api/ships/new', {
      method: 'POST',
      headers: { 'x-fleet-token': token, 'content-type': 'application/json' },
      body: JSON.stringify({ fleet: form.fleet, folder: form.folder, task: form.task, start: form.start ?? 'crew', skipPermissions: form.skipPermissions === true, images: form.images ?? [], agent: form.agent ?? 'claude' }),
    })
    if (res.status === 200) return await res.json()

    return { status: 'error', message: serverError(res.status) }
  } catch {
    return { status: 'error', message: 'Server not reachable.' }
  }
}
