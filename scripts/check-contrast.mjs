// Verifies WCAG AA contrast for token pairs in src/styles/theme.css.
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8')

function block(selector) {
  const start = css.indexOf(`${selector} {`)
  const end = css.indexOf('\n}', start)
  const vars = {}
  for (const m of css.slice(start, end).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)) vars[m[1]] = m[2]
  return vars
}

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const sem = ['success', 'warning', 'danger', 'info', 'p1', 'p2', 'p3', 'tier-a', 'tier-b', 'tier-c']
const pairs = [
  ['fg', 'surface', 4.5],
  ['fg', 'surface-raised', 4.5],
  ['fg', 'surface-sunken', 4.5],
  ['fg-muted', 'surface', 4.5],
  ['fg-muted', 'surface-raised', 4.5],
  ['fg-muted', 'surface-sunken', 4.5],
  ['secondary-fg', 'secondary', 4.5],
  ['secondary-soft-fg', 'secondary-soft', 4.5],
  ['accent-fg', 'accent', 4.5],
  ['accent-soft-fg', 'accent-soft', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'surface-raised', 4.5],
  ['fg', 'selection', 4.5],
  ['border-strong', 'surface', 3],
  ['border-strong', 'surface-raised', 3],
  ['ring', 'surface', 3],
  ['ring', 'surface-raised', 3],
]
for (const s of sem) {
  pairs.push([s, 'surface', 4.5], [s, 'surface-raised', 4.5], [s, `${s}-soft`, 4.5])
}

let fail = 0
for (const mode of [':root', '.dark']) {
  const v = block(mode)
  console.log(`\n== ${mode === ':root' ? 'light' : 'dark'} ==`)
  for (const [f, b, min] of pairs) {
    if (!v[f] || !v[b]) { console.log(`MISSING ${f}/${b}`); fail++; continue }
    const r = ratio(v[f], v[b])
    const ok = r >= min
    if (!ok) fail++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)} (min ${min})  ${f} on ${b}`)
  }
}
console.log(fail ? `\n${fail} failures` : '\nAll pairs pass AA')
process.exit(fail ? 1 : 0)
