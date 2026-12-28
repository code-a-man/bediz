import { expect, test } from 'vitest'
import { emojiClusters } from '../src/text/emoji-clusters.js'

test.skipIf(!('unicodeSets' in RegExp.prototype))('fast emoji clusters follow native RGI boundaries', () => {
  // biome-ignore lint/complexity/useRegexLiterals: Node 18 cannot parse a v-flag literal
  const reference = new RegExp('\\p{RGI_Emoji}', 'gv')
  function compare(text: string) {
    const expected = [...text.matchAll(reference)]
      .filter((m) => text[m.index + m[0].length] !== '\ufe0e')
      .map((m) => ({ index: m.index, segment: m[0] }))
    expect([...emojiClusters(text)].map(({ segment, index }) => ({ segment, index }))).toEqual(expected)
  }

  // Include unassigned pairs, standalone indicators and adjacent flags.
  for (let a = 0; a < 26; a++) {
    const pairs = Array.from({ length: 26 }, (_, b) => String.fromCodePoint(0x1f1e6 + a, 0x1f1e6 + b))
    for (const pair of pairs) compare(`${pair}🇦🇵🇹`)
  }
  for (const person of ['👨', '👩', '🧑']) {
    for (const skin of ['', '🏻', '🏼', '🏽', '🏾', '🏿']) {
      const jobs = ['⚕️', '⚖️', '✈️', ...'🎓🏫🌾🍳🔧🏭💼🔬💻🎤🎨🚀🚒🍼🦯🦼🦽🦰🦱🦳🦲']
      compare(jobs.map((role) => `${person}${skin}\u200d${role}`).join(' '))
    }
  }
  compare('A🚀B😀\ufe0e❤️1️⃣#️⃣*️⃣👩🏽‍💻🇹🇷👍🏽👨‍👩‍👧‍👦🏳️‍🌈👨🏾‍❤️‍💋‍👨🏻')
  compare('1️#️👪🏽🏽⭐️😇‍😇🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}')
})
