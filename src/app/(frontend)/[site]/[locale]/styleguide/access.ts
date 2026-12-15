// The deployed process has no test flag. Host alone must never expose the internal reference.
export function canViewStyleguide(host: string | null) {
  return (
    process.env.NODE_ENV === 'development' ||
    (process.env.PLAYWRIGHT_STYLEGUIDE === '1' &&
      /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host ?? ''))
  )
}
