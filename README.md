# deploy-limits

Check your build folder against your host's file limits before you deploy.

A build can pass locally and then fail on the last step because one file is too big. This happens a lot with in-browser AI, where the `.wasm` runtime alone can be over 25 MiB.

```console
$ npx github:MOHAMMADHMEAD/deploy-limits node_modules/onnxruntime-web/dist
Cloudflare Workers and Pages (Free): 58 files, 135.1 MiB
error    ort-wasm-simd-threaded.jsep.wasm: 27.0 MiB, the limit is 25.0 MiB
error    ort-wasm-simd-threaded.asyncify.wasm: 25.6 MiB, the limit is 25.0 MiB
Over the limit. See https://developers.cloudflare.com/workers/platform/limits/
```

No dependencies. Needs Node.js 22 or newer.

## Use it in CI

```yaml
- run: npm run build
- run: npx github:MOHAMMADHMEAD/deploy-limits dist --host cloudflare
```

It exits with `0` if the folder fits, `1` if something is over a limit, and `2` if it could not run. From 90% of a limit you get a warning, which does not fail the build.

## Options

| Option | What it does |
|---|---|
| `--host <name>` | `cloudflare` (default), `cloudflare-paid`, `netlify` or `github-pages` |
| `--exclude <path>` | Skip a file or folder, relative to the checked folder. Can be repeated. |
| `--json` | Print the result as JSON |

## What it checks

| Host | Limits |
|---|---|
| [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/limits/) and [Pages](https://developers.cloudflare.com/pages/platform/limits/) | 25 MiB per file, 20,000 files (100,000 on paid plans), number and length of `_redirects` and `_headers` rules |
| [Netlify](https://answers.netlify.com/t/is-there-a-storage-or-file-count-limit-for-business-plan-hosting/118172) | 54,000 files per folder |
| [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | 1 GB in total, and [100 MiB per file](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github), which applies when you push the build to a branch |

The numbers were checked on 23 December 2026. If one has changed, please open an issue with a link to the source.

Vercel is not on the list because its documentation gives [no upper limit for build output files](https://vercel.com/docs/limits).

Files your host ignores by itself, for example through `.assetsignore`, are still counted here. Use `--exclude` for those.

## Use it from code

```sh
npm install --save-dev github:MOHAMMADHMEAD/deploy-limits
```

```js
import { checkFolder } from 'deploy-limits'

const result = await checkFolder('dist', { host: 'cloudflare', warnAt: 0.8 })
if (!result.ok) console.log(result.problems)
```

## License

MIT
