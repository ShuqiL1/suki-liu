import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const studio = join(dirname(fileURLToPath(import.meta.url)), '..')
const repository = join(studio, '..')
const built = join(studio, 'dist')
const output = join(studio, 'pages-dist')
const legacy = join(output, 'legacy')

const required = [
  'index.html',
  'home-hero.css',
  'home-hero.js',
  'home-experience.css',
  'home-experience.js',
  'suki_portfolio_assets',
]

if (!existsSync(join(built, 'index.html'))) {
  throw new Error('Run the Vite production build before assembling the Pages artifact.')
}
for (const item of required) {
  if (!existsSync(join(repository, item))) throw new Error(`Missing legacy portfolio item: ${item}`)
}

rmSync(output, { recursive: true, force: true })
cpSync(built, output, { recursive: true })
mkdirSync(legacy, { recursive: true })
for (const item of required) cpSync(join(repository, item), join(legacy, item), { recursive: true })
const entry = join(output, 'index.html')
writeFileSync(entry, readFileSync(entry, 'utf8').replace('href="../index.html"', 'href="./legacy/index.html"'))
writeFileSync(join(output, '.nojekyll'), '')

console.log(`GitHub Pages artifact assembled at ${output}`)
