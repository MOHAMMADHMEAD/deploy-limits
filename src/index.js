import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const MiB = 1024 * 1024
const cloudflareDocs = 'https://developers.cloudflare.com/workers/platform/limits/'

/** Checked against the providers' documentation on 2026-12-23. */
export const hosts = {
  cloudflare: {
    name: 'Cloudflare Workers and Pages (Free)',
    docs: cloudflareDocs,
    maxFileSize: 25 * MiB,
    maxFiles: 20_000,
    rules: true,
  },
  'cloudflare-paid': {
    name: 'Cloudflare Workers and Pages (Paid)',
    docs: cloudflareDocs,
    maxFileSize: 25 * MiB,
    maxFiles: 100_000,
    rules: true,
  },
  netlify: {
    name: 'Netlify',
    docs: 'https://answers.netlify.com/t/is-there-a-storage-or-file-count-limit-for-business-plan-hosting/118172',
    maxFilesPerFolder: 54_000,
  },
  'github-pages': {
    name: 'GitHub Pages',
    docs: 'https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits',
    maxFileSize: 100 * MiB,
    maxTotalSize: 1000 ** 3,
  },
}

const REDIRECTS = { static: 2000, dynamic: 100, length: 1000 }
const HEADERS = { rules: 100, length: 2000 }

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < MiB) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / MiB).toFixed(1)} MiB`
}

async function listFiles(root, exclude) {
  const files = []
  const walk = async (folder) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name)
      const path = relative(root, full).split(sep).join('/')
      if (exclude.has(path)) continue
      if (entry.isDirectory()) {
        await walk(full)
        continue
      }
      // Symlinked files are uploaded as files. Symlinked folders are skipped, they can loop.
      const info = await stat(full).catch(() => null)
      if (info?.isFile()) files.push({ path, size: info.size })
    }
  }
  await walk(root)
  return files
}

const ruleLines = (text) =>
  text.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'))

async function checkRules(root, files, add) {
  const read = async (name) =>
    files.some((file) => file.path === name) ? ruleLines(await readFile(join(root, name), 'utf8')) : []

  const redirects = await read('_redirects')
  const dynamic = redirects.filter((line) => /\*|\/:[A-Za-z]/.test(line.trim().split(/\s+/)[0])).length
  add('redirects', '_redirects', redirects.length - dynamic, REDIRECTS.static, 'static redirects')
  add('redirects', '_redirects', dynamic, REDIRECTS.dynamic, 'dynamic redirects')
  const longest = (lines) => Math.max(0, ...lines.map((line) => line.trim().length))
  add('redirects', '_redirects', longest(redirects), REDIRECTS.length, 'characters in one rule')

  const headers = await read('_headers')
  add('headers', '_headers', headers.filter((line) => !/^\s/.test(line)).length, HEADERS.rules, 'header rules')
  add('headers', '_headers', longest(headers), HEADERS.length, 'characters in one line')
}

export async function checkFolder(folder, options = {}) {
  const { host = 'cloudflare', warnAt = 0.9, exclude = [] } = options
  if (!Object.hasOwn(hosts, host)) {
    throw new Error(`Unknown host "${host}". Use one of: ${Object.keys(hosts).join(', ')}`)
  }
  const limits = hosts[host]
  const files = await listFiles(folder, new Set(exclude.map((path) => path.replace(/^\.\/|\/$/g, ''))))
  const problems = []

  const add = (type, path, actual, limit, unit) => {
    if (limit === undefined || actual <= limit * warnAt) return
    const show = unit === 'bytes' ? formatSize : (n) => n.toLocaleString('en-US')
    const level = actual > limit ? 'error' : 'warning'
    problems.push({
      level,
      type,
      path,
      actual,
      limit,
      message: `${path}: ${show(actual)}${unit === 'bytes' ? '' : ` ${unit}`}, the limit is ${show(limit)}`,
    })
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0)
  for (const file of files) add('file-size', file.path, file.size, limits.maxFileSize, 'bytes')
  add('file-count', '.', files.length, limits.maxFiles, 'files')
  add('total-size', '.', totalSize, limits.maxTotalSize, 'bytes')

  if (limits.maxFilesPerFolder) {
    const counts = new Map()
    for (const { path } of files) {
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
      counts.set(parent, (counts.get(parent) ?? 0) + 1)
    }
    for (const [path, count] of counts) add('folder-count', path, count, limits.maxFilesPerFolder, 'files')
  }
  if (limits.rules) await checkRules(folder, files, add)

  problems.sort((a, b) => a.level.localeCompare(b.level) || b.actual / b.limit - a.actual / a.limit)
  return {
    ok: !problems.some((problem) => problem.level === 'error'),
    host,
    files: files.length,
    totalSize,
    problems,
  }
}
