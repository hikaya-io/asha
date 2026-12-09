/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: the site is served as plain files (GitHub Pages).
  output: 'export',
  // "/asha" on hikaya-io.github.io, empty at a domain root. src/lib/site.ts reads it too.
  basePath: (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, ''),
  // A check build can write elsewhere (NEXT_DIST_DIR=.next-check yarn build), so it doesn't
  // overwrite the .next folder a running `yarn dev` serves from.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  trailingSlash: true,
  images: { unoptimized: true },
}
export default nextConfig
