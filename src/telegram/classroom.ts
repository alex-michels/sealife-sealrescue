import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { Locale } from '../i18n/config'
import type { Launch } from './config'

type Asset = { name: string; blob: Blob }
export type Classroom = { revision: string; files: Record<Locale, Asset[]> }

// Load the four fixed filenames once. The polling loop never accepts or constructs a user path.
export async function readClassroom(dir: string | undefined): Promise<Classroom | undefined> {
  if (!dir) return
  if (!isAbsolute(dir)) throw Error('Use an absolute private classroom directory')
  const base = await realpath(dir)
  const fromRepo = relative(await realpath(process.cwd()), base)
  if (!isAbsolute(fromRepo) && fromRepo.split(sep)[0] !== '..')
    throw Error('Keep classroom files outside the application')
  const files: Classroom['files'] = { en: [], ru: [] }
  const hash = createHash('sha256')
  for (const lang of ['en', 'ru'] as const) {
    for (const format of ['pdf', 'txt'] as const) {
      const name = 'SeaLife-field-notes-' + lang + '.' + format
      const path = join(base, name)
      const stats = await lstat(path)
      if (!stats.isFile() || stats.size < 100 || stats.size > 4_000_000)
        throw Error('Unexpected classroom file')
      const data = await readFile(path)
      if (data.length !== stats.size) throw Error('Classroom changed')
      if (format === 'pdf') {
        if (
          data.subarray(0, 5).toString() !== '%PDF-' ||
          !data.subarray(-32).toString().includes('%%EOF')
        )
          throw Error('Incomplete PDF')
      } else if (!new TextDecoder('utf-8', { fatal: true }).decode(data).includes('https://'))
        throw Error('Missing sources')
      hash.update(name).update(createHash('sha256').update(data).digest())
      const type = format === 'pdf' ? 'application/pdf' : 'text/plain;charset=utf-8'
      files[lang].push({ name, blob: new Blob([new Uint8Array(data)], { type }) })
    }
  }
  return { files, revision: hash.digest('hex') }
}

export function availableSales(launch: Launch | null, kit: Classroom | undefined): Launch | null {
  const sales = launch?.sales
  if (!launch || !sales?.classroom || sales.classroom.revision === kit?.revision) return launch
  return { ...launch, sales: sales.questStars ? { ...sales, classroom: undefined } : undefined }
}
