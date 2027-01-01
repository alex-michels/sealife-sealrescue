export function requireTestDatabase(uri?: string, testUri?: string) {
  if (!uri || uri !== testUri)
    throw new Error('Set DATABASE_URI and DATABASE_URI_TEST to the same test DB')
  const url = new URL(uri)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/[a-z0-9_]+_test$/.test(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Performance fixtures require a dedicated loopback Postgres database ending in _test',
    )
  }
}
