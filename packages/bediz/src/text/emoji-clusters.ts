export const emoji = /\p{Emoji_Presentation}|\ufe0f|\u20e3/u
const presentation =
  // biome-ignore lint/complexity/useRegexLiterals: Node 18 cannot parse a v-flag literal
  'unicodeSets' in RegExp.prototype ? new RegExp('\\p{RGI_Emoji}', 'gv') : undefined
let segmenter: Intl.Segmenter | undefined

// V8 expands the complete RGI string property on first use. Recognize
// common scalars, skin tones and person sequences with scalar properties
// first. Delegate ambiguous boundaries to the runtime's Unicode version.
const common =
  /[👨👩🧑]\p{Emoji_Modifier}?\u200d(?:[⚕⚖✈]\ufe0f|[🎓🏫🌾🍳🔧🏭💼🔬💻🎤🎨🚀🚒🍼🦯🦼🦽🦰🦱🦳🦲])|\p{Regional_Indicator}{2}|[#*0-9]\ufe0f\u20e3|(?!👪)\p{Emoji_Modifier_Base}\p{Emoji_Modifier}|\p{Emoji_Presentation}|\p{Emoji}\ufe0f/gu
// The second letters of the 258 region pairs shared by RGI Emoji 15
// and later, indexed by first letter A..Z. New or invalid pairs go to
// the runtime matcher, which can resume at the second regional indicator.
const regions = (
  'CDEFGILMOQRSTUWXZ ABDEFGHIJLMNOQRSTVWYZ ACDFGHIKLMNOPRUVWXYZ EGJKMOZ ACEGHRSTU IJKMOR ' +
  'ABDEFGHILMNPQRSTUWY KMNRTU CDELMNOQRST EMOP EGHIMNPRWYZ ABCIKRSTUVY ACDEFGHKLMNOPQRSTUVWXYZ ' +
  'ACEFGILOPRUZ M AEFGHKLMNRSTWY A EOSUW ABCDEGHIJKLMNORSTVXYZ ACDFGHJKLMNORTVWZ AGMNSYZ ACEGINU FS K ET AMW'
).split(' ')

function unknownRegion(segment: string) {
  const first = segment.charCodeAt(1) - 0xdde6
  if (segment.charCodeAt(0) !== 0xd83c || first < 0 || first >= 26) return false
  return (
    segment.length !== 4 || !regions[first].includes(String.fromCharCode(65 + segment.charCodeAt(3) - 0xdde6))
  )
}

export function* emojiClusters(text: string) {
  if (presentation) {
    for (const match of text.matchAll(common)) {
      const segment = match[0]
      const index = match.index
      const end = index + segment.length
      const next = text.charCodeAt(end)
      if (
        next === 0x200d ||
        next === 0xdb40 ||
        unknownRegion(segment) ||
        (segment.length === 2 && segment.endsWith('\ufe0f') && /^[#*0-9]/.test(segment))
      ) {
        for (const rest of text.slice(index).matchAll(presentation)) {
          const start = index + rest.index
          if (text[start + rest[0].length] !== '\ufe0e') yield { segment: rest[0], index: start }
        }
        return
      }
      if (next !== 0xfe0e) yield { segment, index }
    }
    return
  }
  // Keep joined emoji together on Node 18, which lacks Unicode string properties.
  segmenter ??= new Intl.Segmenter()
  for (const cluster of segmenter.segment(text))
    if (emoji.test(cluster.segment) && !cluster.segment.includes('\ufe0e')) yield cluster
}
