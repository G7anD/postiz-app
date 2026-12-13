// Public base URL of this Postiz instance for the things that have to be
// reachable from the internet independently of the web UI: media file URLs and
// the OAuth callbacks of the channels. PUBLIC_BASE_URL is optional; when it is
// not set everything falls back to FRONTEND_URL, so behaviour is unchanged.
// The env is read on every call (never cached at module load).

const trimTrailingSlashes = (value: string) => value.replace(/\/+$/, '');

// The base used for NEW urls. Only PUBLIC_BASE_URL is normalised; FRONTEND_URL
// is returned exactly as it is in the env (the pre-existing behaviour).
export const publicBaseUrl = (): string | undefined => {
  const publicBase = trimTrailingSlashes(
    (process.env.PUBLIC_BASE_URL || '').trim()
  );
  return publicBase || process.env.FRONTEND_URL;
};

// Every base a stored url may start with: media saved before PUBLIC_BASE_URL
// was set still carries the FRONTEND_URL prefix. Deduplicated, new base first.
export const knownPublicBaseUrls = (fallback?: string): string[] => {
  const bases = [publicBaseUrl(), process.env.FRONTEND_URL].filter(
    (base, index, all): base is string =>
      !!base && all.indexOf(base) === index
  );
  return bases.length || !fallback ? bases : [fallback];
};

// If `path` starts with one of the known bases (on a path boundary, so
// `https://brendi.uz.evil/x` never matches `https://brendi.uz`), returns what
// follows the base (e.g. `/uploads/2026/12/13/<id>.mp4`), otherwise undefined.
export const stripKnownPublicBase = (
  path: string,
  fallback?: string
): string | undefined => {
  for (const base of knownPublicBaseUrls(fallback)) {
    if (
      path.startsWith(base) &&
      (base.endsWith('/') || path.charAt(base.length) === '/')
    ) {
      return path.slice(base.length);
    }
  }
  return undefined;
};

// OAuth callback of a channel provider, as registered at the provider
// (Meta, Google, ...). generateAuthUrl and authenticate must use the same value.
export const socialRedirectUri = (provider: string) =>
  `${publicBaseUrl()}/integrations/social/${provider}`;
