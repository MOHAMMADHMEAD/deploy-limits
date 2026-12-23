export type Host = 'cloudflare' | 'cloudflare-paid' | 'netlify' | 'github-pages'

export interface HostLimits {
  name: string
  docs: string
  maxFileSize?: number
  maxFiles?: number
  maxFilesPerFolder?: number
  maxTotalSize?: number
  rules?: boolean
}

export interface Problem {
  level: 'error' | 'warning'
  type: 'file-size' | 'file-count' | 'folder-count' | 'total-size' | 'redirects' | 'headers'
  path: string
  actual: number
  limit: number
  message: string
}

export interface Result {
  ok: boolean
  host: Host
  files: number
  totalSize: number
  problems: Problem[]
}

export interface Options {
  /** Default: `cloudflare`. */
  host?: Host
  /** Share of a limit at which a warning is reported. Default: `0.9`. */
  warnAt?: number
  /** Files or folders to skip, relative to the checked folder. */
  exclude?: string[]
}

export const hosts: Record<Host, HostLimits>
export function checkFolder(folder: string, options?: Options): Promise<Result>
export function formatSize(bytes: number): string
