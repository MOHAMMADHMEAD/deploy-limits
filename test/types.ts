import { checkFolder, hosts, type Problem } from '../src/index.js'

const result = await checkFolder('dist', { host: 'netlify', exclude: ['maps'] })
const problems: Problem[] = result.problems
const limit: number | undefined = hosts.cloudflare.maxFileSize
// @ts-expect-error unknown host
checkFolder('dist', { host: 'nope' })
console.log(problems, limit)
