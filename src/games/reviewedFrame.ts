// EU-05. Only local bundles reviewed alongside their UI may receive a game frame.
// Match the whole path and slug, including legacy records predating validation.
export const gameFrames = new Map([
  ['seal-the-hunter', '/games/seal-hunt-v1/index.html'],
  ['quiet-cove', '/games/quiet-cove-v1/index.html'],
  ['seal-run', '/games/seal-run-v1/index.html'],
])

export function reviewedFrame(slug: string, value: unknown): string | null {
  const local = gameFrames.get(slug)
  return local && local === value ? local : null
}
