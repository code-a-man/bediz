import { type Variations, variationSettings } from './face.js'
import { supportsFeature } from './sfnt.js'

const enums = {
  fontKerning: ['auto', 'normal', 'none'],
  fontOpticalSizing: ['auto', 'none'],
  fontVariantCaps: [
    'normal',
    'small-caps',
    'all-small-caps',
    'petite-caps',
    'all-petite-caps',
    'unicase',
    'titling-caps',
  ],
  fontVariantPosition: ['normal', 'sub', 'super'],
  textRendering: ['auto', 'optimizeSpeed', 'optimizeLegibility', 'geometricPrecision'],
} as const

const groups = {
  fontVariantNumeric: [
    ['lining-nums', 'oldstyle-nums'],
    ['proportional-nums', 'tabular-nums'],
    ['diagonal-fractions', 'stacked-fractions'],
    ['ordinal'],
    ['slashed-zero'],
  ],
  fontVariantLigatures: [
    ['common-ligatures', 'no-common-ligatures'],
    ['discretionary-ligatures', 'no-discretionary-ligatures'],
    ['historical-ligatures', 'no-historical-ligatures'],
    ['contextual', 'no-contextual'],
  ],
}

export type TextSettings = {
  [K in keyof typeof enums]: (typeof enums)[K][number]
} & {
  fontVariantNumeric: string
  fontVariantLigatures: string
  fontFeatureSettings: Variations
  language?: string
}

export const defaults: TextSettings = {
  fontKerning: 'auto',
  fontOpticalSizing: 'auto',
  fontVariantCaps: 'normal',
  fontVariantPosition: 'normal',
  textRendering: 'auto',
  fontVariantNumeric: 'normal',
  fontVariantLigatures: 'normal',
  fontFeatureSettings: { css: 'normal', axes: new Map() },
}

// Language systems that commonly expose Latin localized forms.
const languages = new Map([
  ['tr', 'TRK '],
  ['az', 'AZE '],
  ['nl', 'NLD '],
  ['ca', 'CAT '],
  ['ro', 'ROM '],
])

export function updateSettings(current: TextSettings, key: keyof TextSettings, value: string) {
  if (key === 'language') {
    const code = value.split('-', 1)[0].toLowerCase()
    const language = languages.has(code) || /^(ja|ko|zh)$/.test(code) ? code : undefined
    if (language !== current.language) return { ...current, language }
    return
  }
  if (key === 'fontFeatureSettings') {
    const features = variationSettings(value, true)
    if (features && current.fontFeatureSettings.css !== features.css)
      return { ...current, fontFeatureSettings: features }
    return
  }
  if (key !== 'fontKerning' && key !== 'textRendering' && key !== 'fontVariantCaps')
    value = value
      .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
      .trim()
      .toLowerCase()
  if (key === 'fontVariantLigatures' || key === 'fontVariantNumeric') {
    if (value !== 'normal' && !(key === 'fontVariantLigatures' && value === 'none')) {
      const ordered: string[] = []
      for (const part of value.split(/\s+/)) {
        const group = groups[key].findIndex((choices) => choices.includes(part))
        if (group === -1 || ordered[group]) return
        ordered[group] = part
      }
      const parts = ordered.filter(Boolean)
      value = parts.length === 4 && parts.every((p) => p.startsWith('no-')) ? 'none' : parts.join(' ')
    }
  } else if (!enums[key].some((choice) => choice === value)) return
  if (current[key] !== value) return { ...current, [key]: value }
}

const tags: Record<string, string[]> = {
  'small-caps': ['smcp'],
  'all-small-caps': ['smcp', 'c2sc'],
  'petite-caps': ['pcap'],
  'all-petite-caps': ['pcap', 'c2pc'],
  unicase: ['unic'],
  'titling-caps': ['titl'],
  sub: ['subs'],
  super: ['sups'],
  'lining-nums': ['lnum'],
  'oldstyle-nums': ['onum'],
  'proportional-nums': ['pnum'],
  'tabular-nums': ['tnum'],
  'diagonal-fractions': ['frac'],
  'stacked-fractions': ['afrc'],
  ordinal: ['ordn'],
  'slashed-zero': ['zero'],
  'common-ligatures': ['liga', 'clig'],
  'discretionary-ligatures': ['dlig'],
  'historical-ligatures': ['hlig'],
  contextual: ['calt'],
  none: ['liga', 'clig', 'dlig', 'hlig', 'calt'],
}

export function syntheticCaps(data: Buffer, caps: TextSettings['fontVariantCaps']) {
  if (caps === 'normal' || caps === 'titling-caps' || supportsFeature(data, tags[caps][0])) return
  if (caps === 'unicase') return 'upper'
  return caps.startsWith('all-') ? 'all' : 'lower'
}

// Recorded commands keep this immutable list of OpenType tag/value pairs.
// Explicit font-feature-settings take precedence over the higher-level properties.
export function fontFeatures(settings: TextSettings) {
  if (settings === defaults) return
  const values = new Map<number, number>()
  const tag = settings.language && languages.get(settings.language)
  if (tag) values.set(0x6c6f636c, Buffer.from(tag).readUInt32BE())
  if (settings.textRendering === 'optimizeSpeed') {
    values.set(0x6c696761, 0)
    values.set(0x636c6967, 0)
    values.set(0x63616c74, 0)
  }
  if (settings.fontKerning === 'none') values.set(0x6b65726e, 0)
  for (const variant of [
    settings.fontVariantCaps,
    settings.fontVariantPosition,
    settings.fontVariantNumeric,
    settings.fontVariantLigatures,
  ]) {
    if (variant === 'normal') continue
    for (const item of variant.split(' ')) {
      const enabled = !item.startsWith('no-') && item !== 'none'
      for (const tag of tags[item.replace(/^no-/, '')]) {
        const key = Buffer.from(tag).readUInt32BE()
        // CSS common ligatures still yield to letter spacing. Only an explicit
        // low-level setting forces a ligature across spaced characters.
        if (item === 'common-ligatures' || item === 'contextual') values.delete(key)
        else values.set(key, Number(enabled))
      }
    }
  }
  for (const [key, value] of settings.fontFeatureSettings.axes) values.set(key, value)
  if (!values.size) return
  const data = Buffer.allocUnsafe(8 * values.size)
  let offset = 0
  for (const [tag, value] of values) {
    data.writeUInt32BE(tag, offset)
    data.writeInt32BE(value, offset + 4)
    offset += 8
  }
  return data
}
