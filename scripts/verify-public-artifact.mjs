import { readdir, readFile, stat } from 'node:fs/promises'
import { resolve, relative, sep } from 'node:path'

const artifactRoot = resolve(process.cwd(), 'dist')
const allowedPaths = [
  /^index\.html$/,
  /^assets\/[A-Za-z0-9_.-]+\.(?:css|js|png|webp)$/,
]
const textExtensions = /\.(?:css|html|js)$/i
const forbiddenSourceHints = [
  /sourceMappingURL/i,
  /sourcesContent/i,
]

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const absolutePath = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...await collectFiles(absolutePath))
    } else if (entry.isFile()) {
      files.push(absolutePath)
    }
  }

  return files
}

const files = await collectFiles(artifactRoot)
const publicPaths = files.map((file) => relative(artifactRoot, file).split(sep).join('/'))
const violations = []

for (const [index, publicPath] of publicPaths.entries()) {
  const absolutePath = files[index]
  if (!allowedPaths.some((pattern) => pattern.test(publicPath))) {
    violations.push(`unexpected public file: ${publicPath}`)
    continue
  }

  const fileStat = await stat(absolutePath)
  if (fileStat.size === 0) {
    violations.push(`empty public file: ${publicPath}`)
  }

  if (textExtensions.test(publicPath)) {
    const content = await readFile(absolutePath, 'utf8')
    for (const hint of forbiddenSourceHints) {
      if (hint.test(content)) {
        violations.push(`source metadata found in: ${publicPath}`)
      }
    }
  }
}

if (!publicPaths.includes('index.html')) {
  violations.push('missing public entry: index.html')
}
if (!publicPaths.some((publicPath) => /^assets\/.+\.js$/.test(publicPath))) {
  violations.push('missing public JavaScript bundle')
}

if (violations.length > 0) {
  console.error('Public artifact verification failed:')
  for (const violation of violations) console.error(`- ${violation}`)
  process.exit(1)
}

console.log(`Public artifact verified: ${publicPaths.length} allowlisted files.`)
