import { readdir, readFile, stat } from 'node:fs/promises'
import { resolve, relative, sep } from 'node:path'

const artifactRoot = resolve(process.cwd(), 'dist')
const allowedPaths = [
  /^index\.html$/,
  /^robots\.txt$/,
  /^sitemap\.xml$/,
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
if (!publicPaths.includes('robots.txt')) {
  violations.push('missing crawler policy: robots.txt')
}
if (!publicPaths.includes('sitemap.xml')) {
  violations.push('missing crawler index: sitemap.xml')
}
if (!publicPaths.some((publicPath) => /^assets\/.+\.js$/.test(publicPath))) {
  violations.push('missing public JavaScript bundle')
}

const indexHtml = await readFile(resolve(artifactRoot, 'index.html'), 'utf8')
const requiredIndexSignals = [
  'Keyan Hu (胡柯彦)',
  'https://keyanhu-git.github.io/',
  'application/ld+json',
  'ProfilePage',
  '0000-0003-0168-5606',
]
for (const signal of requiredIndexSignals) {
  if (!indexHtml.includes(signal)) {
    violations.push(`missing search identity signal: ${signal}`)
  }
}

const robotsTxt = await readFile(resolve(artifactRoot, 'robots.txt'), 'utf8')
if (!robotsTxt.includes('Sitemap: https://keyanhu-git.github.io/sitemap.xml')) {
  violations.push('robots.txt does not advertise the canonical sitemap')
}

const sitemapXml = await readFile(resolve(artifactRoot, 'sitemap.xml'), 'utf8')
for (const url of ['https://keyanhu-git.github.io/', 'https://keyanhu-git.github.io/LTP-BIT/']) {
  if (!sitemapXml.includes(`<loc>${url}</loc>`)) {
    violations.push(`sitemap is missing canonical URL: ${url}`)
  }
}

if (violations.length > 0) {
  console.error('Public artifact verification failed:')
  for (const violation of violations) console.error(`- ${violation}`)
  process.exit(1)
}

console.log(`Public artifact verified: ${publicPaths.length} allowlisted files.`)
