export const SITE_NAME = 'asha'
/**
 * The path the site is served under, such as "/asha" on hikaya-io.github.io, or "" at a domain
 * root. next.config.mjs reads the same variable as Next's basePath, which next/link and the router
 * add on their own; anything that loads a file from public/ (the data JSON) goes through publicPath().
 */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '')
/** A public/ file's URL with the base path, such as "/asha/data/sgn.json". */
export function publicPath(path: string): string {
  return `${BASE_PATH}${path}`
}

/** The GitHub repo that receives reports from the help menu. */
export const REPO_URL = 'https://github.com/hikaya-io/asha'
