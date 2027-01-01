import { lstat, open, readFile, realpath, rename, unlink } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { z } from 'zod'
import type { Ledger } from './monitor'

const state = z.strictObject({
  codes: z.array(z.string().regex(/^[a-z. ]{1,100}$/)).max(32),
  status: z.enum(['pending', 'confirmed']),
  at: z.iso.datetime(),
})

// Single worker account on one server. The ledger contains no tokens, recipients, paths or DB values.
export async function withLedger<T>(root: string, run: (ledger: Ledger) => Promise<T>) {
  const attrs = await lstat(root)
  if (
    !isAbsolute(root) ||
    !attrs.isDirectory() ||
    resolve(root) !== (await realpath(root)) ||
    process.getuid?.() !== attrs.uid ||
    (attrs.mode & 0o077) !== 0
  ) {
    throw Error('Use a private worker directory')
  }
  const lock = join(root, 'active.lock')
  const file = join(root, 'last.json')
  const handle = await open(lock, 'wx', 0o600)
  try {
    return await run({
      async read() {
        let meta
        try {
          meta = await lstat(file)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
          throw error
        }
        if (
          !meta.isFile() ||
          meta.size > 8192 ||
          meta.uid !== attrs.uid ||
          (meta.mode & 0o077) !== 0
        )
          throw Error('Invalid delivery file')
        return state.parse(JSON.parse(await readFile(file, 'utf8')))
      },
      async set(next) {
        const body = JSON.stringify(state.parse(next)) + '\n'
        const temp = join(root, 'next-' + process.pid + '.json')
        const dest = await open(temp, 'wx', 0o600)
        try {
          await dest.writeFile(body)
          await dest.sync()
        } finally {
          await dest.close()
        }
        await rename(temp, file)
        const directory = await open(root, 'r')
        try {
          await directory.sync()
        } finally {
          await directory.close()
        }
      },
    })
  } finally {
    await handle.close()
    await unlink(lock)
  }
}
