import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const dir = join(process.cwd(), 'public/games/seal-run-v1/assets')
function frames(version: 4 | 5) {
  const file = join(dir, `prompts-v${version}.json`)
  const manifest: { assets: Array<{ id: string; files: string[] }> } = JSON.parse(
    readFileSync(file, 'utf8'),
  )
  return new Map(manifest.assets.map((a) => [a.id, a.files]))
}

it('SR-21 · old and current manifests share identical frames and keep recropped ones', () => {
  const files = new Set(readdirSync(dir))
  const original = frames(4)
  const corrected = frames(5)
  for (const rows of [original, corrected]) {
    for (const group of rows.values()) {
      for (const name of group) expect(files.has(name), name).toBe(true)
    }
  }
  for (const id of ['galapagos-shark', 'orca-northern']) {
    for (const i of [0, 2]) {
      expect(original.get(id)?.[i]).toBe(`${id}-v5-${i}.webp`)
      expect(original.get(id)?.[i]).toBe(corrected.get(id)?.[i])
      expect(files.has(`${id}-v4-${i}.webp`)).toBe(false)
    }
    for (const i of [1, 3]) {
      expect(original.get(id)?.[i]).toBe(`${id}-v4-${i}.webp`)
      expect(corrected.get(id)?.[i]).toBe(`${id}-v5-${i}.webp`)
    }
  }
})
