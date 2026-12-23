import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { checkFolder, hosts } from '../src/index.js'

const MiB = 1024 * 1024
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url))

// Sparse files, so a 25 MiB fixture takes no disk space.
async function folder(t, files) {
  const root = await mkdtemp(join(tmpdir(), 'deploy-limits-'))
  t.after(() => rm(root, { recursive: true }))
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), typeof content === 'string' ? content : '')
    if (typeof content === 'number') await truncate(join(root, path), content)
  }
  return root
}

test('a file exactly at the limit is a warning, one byte more is an error', async (t) => {
  const root = await folder(t, { 'a.wasm': 25 * MiB, 'assets/b.wasm': 25 * MiB + 1, 'index.html': 'hi' })
  const result = await checkFolder(root)
  assert.equal(result.ok, false)
  assert.equal(result.files, 3)
  assert.deepEqual(result.problems.map((p) => [p.level, p.path]), [['error', 'assets/b.wasm'], ['warning', 'a.wasm']])
})

test('exclude skips files and folders', async (t) => {
  const root = await folder(t, { 'big.map': 30 * MiB, 'maps/x.map': 30 * MiB, 'index.html': 'hi' })
  const result = await checkFolder(root, { exclude: ['big.map', './maps/'] })
  assert.deepEqual([result.ok, result.files], [true, 1])
})

test('counts files in total for Cloudflare and per folder for Netlify', async (t) => {
  const root = await folder(t, { 'a/1': '', 'a/2': '', 'b/1': '', 'b/2': '' })
  const saved = [hosts.cloudflare.maxFiles, hosts.netlify.maxFilesPerFolder]
  t.after(() => ([hosts.cloudflare.maxFiles, hosts.netlify.maxFilesPerFolder] = saved))
  hosts.cloudflare.maxFiles = 3
  hosts.netlify.maxFilesPerFolder = 3
  assert.equal((await checkFolder(root)).problems[0].type, 'file-count')
  assert.equal((await checkFolder(root, { host: 'netlify' })).ok, true)
})

test('GitHub Pages has a total size limit', async (t) => {
  const files = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`${i}.bin`, 90 * MiB]))
  const result = await checkFolder(await folder(t, files), { host: 'github-pages', warnAt: 1 })
  assert.deepEqual(result.problems.map((p) => p.type), ['total-size'])
})

test('Cloudflare redirect and header rules', async (t) => {
  const redirects = ['# comment', '', ...Array.from({ length: 101 }, (_, i) => `/old${i}/* /new${i}/:splat 301`)]
  const headers = Array.from({ length: 101 }, (_, i) => `/p${i}\n  X-Test: 1`)
  const root = await folder(t, { _redirects: redirects.join('\n'), _headers: headers.join('\n') })
  assert.deepEqual((await checkFolder(root)).problems.map((p) => p.type).sort(), ['headers', 'redirects'])
})

test('a looping symlink does not hang', async (t) => {
  const root = await folder(t, { 'index.html': 'hi' })
  await symlink(root, join(root, 'loop'))
  assert.equal((await checkFolder(root)).files, 1)
})

test('CLI exit codes', async (t) => {
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  const good = await folder(t, { 'index.html': 'hi' })
  const bad = await folder(t, { 'a.wasm': 26 * MiB })
  assert.equal(run(good).status, 0)
  const failed = run(bad)
  assert.equal(failed.status, 1)
  assert.match(failed.stdout, /a\.wasm: 26\.0 MiB, the limit is 25\.0 MiB/)
  assert.equal(JSON.parse(run(bad, '--json').stdout).ok, false)
  for (const args of [[], [good, '--host', 'toString'], [join(good, 'missing')], [good, '--nope']]) {
    assert.equal(run(...args).status, 2, args.join(' '))
  }
})
