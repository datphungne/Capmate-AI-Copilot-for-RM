/**
 * Copy the backend's demo reference data into public/data/static/ for the static (GitHub Pages) build.
 * The backend JSON stays the single source of truth; the copies are git-ignored.
 * Run: node scripts/build-static-data.mjs   (npm run build:pages runs it first)
 */
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public/data/static')
const files = ['demo_accounts.json', 'demo_case_metadata.json', 'demo_credentials.json']

mkdirSync(out, { recursive: true })
for (const file of files) copyFileSync(join(root, 'backend/app', file), join(out, file))
console.log(`static demo data: ${files.length} files -> public/data/static/`)
