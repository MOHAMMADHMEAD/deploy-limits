#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { checkFolder, formatSize, hosts } from './index.js'

const help = `Usage: deploy-limits <folder> [options]

  --host <name>      ${Object.keys(hosts).join(', ')} (default: cloudflare)
  --exclude <path>   Skip a file or folder, relative to <folder>. Can be repeated.
  --json             Print the result as JSON
  --help             Show this help

Exit codes: 0 fits, 1 over a limit, 2 could not run`

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      host: { type: 'string', default: 'cloudflare' },
      exclude: { type: 'string', multiple: true, default: [] },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(help)
  } else if (positionals.length !== 1) {
    console.error(help)
    process.exitCode = 2
  } else {
    const result = await checkFolder(positionals[0], values)
    if (values.json) {
      console.log(JSON.stringify(result, null, 2))
    } else {
      const { name, docs } = hosts[result.host]
      console.log(`${name}: ${result.files.toLocaleString('en-US')} files, ${formatSize(result.totalSize)}`)
      for (const problem of result.problems) console.log(`${problem.level.padEnd(7)}  ${problem.message}`)
      console.log(result.ok ? 'Fits the known limits.' : `Over the limit. See ${docs}`)
    }
    process.exitCode = result.ok ? 0 : 1
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
