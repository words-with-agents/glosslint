// What the glossary viewer shows of a glossary file: its title, intro and file rules as the file writes them, its own
// terms and the preset terms apart, and the problems `glosslint doctor` reports. The docs page, the playground tab and
// any other host read a file with `loadGlossary` and give the result to `<GlossaryViewer>`.
import { BLOCKING, type GlossaryProblem, readGlossary } from '../../../src/glossary-text.ts'
import { applyStyle } from '../../../src/matcher/forms.ts'
import { createMatcher } from '../../../src/matcher.ts'
import inclusive from '../../../src/presets/inclusive.ts'
import tech from '../../../src/presets/tech.ts'
import { avoidsOf } from '../../../src/glossary-entry.ts'
import type { Corpus, Matcher, Term } from '../../../src/types.ts'

/** Where a glossary came from, as the header links it: `words-with-agents/glosslint · examples/basic`. */
export interface GlossarySource {
  label: string
  href: string
  /** `owner/repo` or `owner/repo/folder`, for a repo's `.agents/glossary.md` on its default branch. */
  short?: string
}

export interface LoadedGlossary {
  title: string
  intro: string
  /** The file rules as written: `Presets`, `Allow` and `Casing`. */
  fields: Partial<Record<'Presets' | 'Allow' | 'Casing', string>>
  problems: GlossaryProblem[]
  source?: GlossarySource
  /** A problem from G004 to G008 leaves no corpus, so the viewer shows only the problems. */
  blocked: boolean
  corpus?: Corpus
  matcher?: Matcher
  /** The file's own terms, by name. */
  own: Term[]
  /** The terms the presets add, by name. Search finds them; the list doesn't show them. */
  extra: Term[]
}

const TECH = new Set(tech.terms)
const INCLUSIVE = new Set(inclusive.terms)

/** The preset a term comes from, or `undefined` for the file's own terms. */
export const originOf = (term: Term) => TECH.has(term) ? 'tech' : INCLUSIVE.has(term) ? 'inclusive' : undefined

export const isBlocking = (problem: GlossaryProblem) => BLOCKING.has(problem.code)

const byName = (a: Term, b: Term) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' })

// The title, intro and file rules, from the lines between `# Title` and the first `##`, skipping HTML comments.
function headOf(text: string): Pick<LoadedGlossary, 'title' | 'intro' | 'fields'> {
  const lines = text.split(/\r?\n/)
  const at = lines.findIndex(line => /^#\s/.test(line))
  const intro: string[] = []
  const fields: LoadedGlossary['fields'] = {}
  let comment = false
  for (const line of at < 0 ? [] : lines.slice(at + 1)) {
    if (/^##\s/.test(line)) break
    if (comment) {
      comment = !line.includes('-->')
      continue
    }
    if (line.trim().startsWith('<!--')) {
      comment = !line.includes('-->')
      continue
    }
    const field = line.match(/^(Presets|Allow|Casing):\s*(.*)$/)
    if (field) fields[field[1] as keyof LoadedGlossary['fields']] = field[2]!.trim()
    else if (!Object.keys(fields).length) intro.push(line)
  }
  return { title: at < 0 ? '' : lines[at]!.replace(/^#\s+/, '').trim(), intro: intro.join(' ').trim(), fields }
}

export function loadGlossary(text: string, source?: GlossarySource): LoadedGlossary {
  const { problems, corpus } = readGlossary(text)
  const base = { ...headOf(text), problems, source }
  if (!corpus) return { ...base, blocked: true, own: [], extra: [] }
  const own: Term[] = []
  const extra: Term[] = []
  for (const term of corpus.terms) (originOf(term) ? extra : own).push(term)
  return { ...base, blocked: false, corpus, matcher: createMatcher(corpus), own: own.sort(byName), extra: extra.sort(byName) }
}

const PRESET_HINT: Record<string, string> = {
  tech: 'tech fixes names: Github → GitHub.',
  inclusive: 'inclusive swaps words: whitelist → allowlist.',
}

/** One plain line per file rule, for someone who has never read the format, with an example from the file itself. */
export function ruleHints(glossary: LoadedGlossary): Record<'Presets' | 'Allow' | 'Casing', string> {
  const { fields, own, corpus } = glossary
  const names = (fields.Presets ?? '').split(',').map(name => name.trim()).filter(name => PRESET_HINT[name])
  const presets = ['Built-in lists checked on top of this file.', ...names.map(name => PRESET_HINT[name]), 'Not listed below; search finds them.'].join(' ')

  const avoided = own.flatMap(term => avoidsOf(term).map(avoid => avoid.word.toLowerCase()))
  let allow = 'Phrases that always pass, even when a word inside is flagged on its own. It adds no term.'
  for (const phrase of (fields.Allow ?? '').split(',').map(part => part.trim().toLowerCase()).filter(Boolean)) {
    const word = avoided.find(avoid => avoid !== phrase && ` ${phrase} `.includes(` ${avoid} `))
    if (word) {
      allow = `Phrases that always pass. “${phrase}” is fine; “${word}” alone is still flagged. It adds no term.`
      break
    }
  }

  let casing = ''
  const byPlace = own.find(term => term.case === 'context')
  if (byPlace) {
    const file = corpus?.casing ?? {}
    const label = file.label ?? 'title'
    casing = `Capitals for terms that change by place: ${applyStyle(label, byPlace.term, true)} on a button, ${applyStyle(file.header ?? label, byPlace.term, true)} in a table header, ${applyStyle(file.sentence ?? 'sentence', byPlace.term, false)} in a sentence.`
    const fixed = own.find(term => term.case === 'exact' && /\p{Lu}/u.test(term.term)) ?? own.find(term => term.case === 'exact')
    if (fixed) casing += ` Fixed names like ${fixed.term} ignore it.`
  }
  return { Presets: presets, Allow: allow, Casing: casing }
}

/** How well `term` answers `query`, lowercased: 3 exact, 2 prefix, 1 contains, 0 not at all. */
export function score(term: Term, query: string): number {
  const haystack = [term.term, ...term.abbr ?? [], ...avoidsOf(term).map(avoid => avoid.word), ...Object.values(term.translations ?? {})]
  let best = 0
  for (const text of haystack) {
    const lower = text.toLowerCase()
    best = Math.max(best, lower === query ? 3 : lower.startsWith(query) ? 2 : lower.includes(query) ? 1 : 0)
  }
  return best
}

export const slugOf = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
