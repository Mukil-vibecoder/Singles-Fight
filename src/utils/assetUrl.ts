/**
 * Resolves a static asset path relative to Vite's `import.meta.env.BASE_URL`
 * so assets work reliably locally, in `vite preview`, on subpaths, and on Vercel.
 * Safe in headless Node unit tests where `import.meta.env` may be undefined.
 */
export function assetUrl(relativePath: string): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL ?? '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.replace(/^\/+/, '');
  return `${cleanBase}${cleanRel}`;
}
