import { readFileSync } from 'node:fs'

export type Leg = { id: string; name: string; state: string; question: string; exit: string }
export type Brief = {
  status: 'none' | 'ok' | 'unreadable'
  summary: string
  destination: string
  draft: boolean
  legs: Leg[]
  currentLeg: string | null
}

export const noBrief = (status: Brief['status'] = 'none'): Brief =>
  ({ status, summary: '', destination: '', draft: false, legs: [], currentLeg: null })

const KEY = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/

function scalar(raw = ''): string {
  const v = raw.trim()
  const q = v[0]
  if (q !== '"' && q !== "'") return v.replace(/(^|\s)#.*$/, '').trim()
  if (v.length >= 2 && v.at(-1) === q) return v.slice(1, -1)
  const closed = new RegExp(`^${q}([^${q}]*)${q}\\s+#.*$`).exec(v)
  if (!closed) throw new Error('unclosed quote')

  return closed[1]
}

function frontmatter(text: string): string[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines[0].trim() !== '---') throw new Error('no frontmatter')
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
  if (end < 0) throw new Error('frontmatter not closed')

  return lines.slice(1, end).filter(l => l.trim() !== '' && !l.trim().startsWith('#'))
}

// Reads the frontmatter only: top-level strings, booleans and `legs:` as a list of flat maps.
export function parseBrief(text: string): Brief {
  const top: Record<string, string> = {}
  const legs: Leg[] = []
  let inLegs = false
  let leg: Record<string, string> | null = null
  const flush = () => {
    if (leg) legs.push({ id: leg.id ?? '', name: leg.name ?? '', state: (leg.state ?? '').toLowerCase(), question: leg.question ?? '', exit: leg.exit ?? '' })
    leg = null
  }
  for (const line of frontmatter(text)) {
    if (inLegs && /^(\s|-\s)/.test(line)) {
      const item = /^\s*-\s+(.*)$/.exec(line)
      const m = KEY.exec(item ? item[1] : line.trim())
      if (!m) throw new Error('bad leg line')
      if (item) flush()
      const current: Record<string, string> | null = item ? {} : leg
      if (!current) throw new Error('bad leg line')
      leg = current
      current[m[1]] = scalar(m[2])
      continue
    }
    flush()
    inLegs = false
    const m = KEY.exec(line)
    if (!m) throw new Error('bad line')
    if (m[1] === 'legs') {
      const rest = scalar(m[2])
      if (rest !== '' && rest !== '[]') throw new Error('legs must be a list')
      inLegs = rest === ''
    } else {
      top[m[1]] = scalar(m[2])
    }
  }
  flush()

  return {
    status: 'ok',
    summary: top.summary ?? '',
    destination: top.destination ?? '',
    draft: top.draft?.toLowerCase() === 'true',
    legs,
    currentLeg: legs.find(l => l.state === 'open')?.id ?? null,
  }
}

export function readBrief(path: string | undefined): Brief {
  if (!path) return noBrief()
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (e) {
    return noBrief((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'none' : 'unreadable')
  }
  try {
    return parseBrief(text)
  } catch {
    return noBrief('unreadable')
  }
}
