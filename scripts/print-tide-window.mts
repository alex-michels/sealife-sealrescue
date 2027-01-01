import { createHash } from 'node:crypto'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, relative, sep } from 'node:path'
import sharp from 'sharp'
import { artRevision } from '../src/support/printStore'

async function main() {
  const args = process.argv.slice(2)
  if (args.length > 0 && (args.length !== 2 || args[0] !== '--output'))
    throw Error('Use --output with one absolute PNG filename')
  const svg = (await readFile('public/brand/sealife/tide-window.svg', 'utf8')).replace(
    /\r\n/g,
    '\n',
  )
  const revision = createHash('sha256').update(svg).digest('hex')
  if (revision !== artRevision) throw Error('Review the changed illustration before export')
  const png = await sharp(Buffer.from(svg), { density: 360 })
    .resize(4500, 5400, { fit: 'contain', background: '#00000000' })
    .toColourspace('srgb')
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 9 })
    .toBuffer()
  const { width, height, density, format, hasAlpha, space } = await sharp(png).metadata()
  if (
    width !== 4500 ||
    height !== 5400 ||
    density !== 300 ||
    format !== 'png' ||
    !hasAlpha ||
    space !== 'srgb' ||
    png.byteLength > 100_000_000
  )
    throw Error('Check print file')
  if (args.length) {
    const dest = args[1]
    if (!isAbsolute(dest) || extname(dest).toLowerCase() !== '.png')
      throw Error('Choose an absolute PNG filename')
    const dir = relative(await realpath(process.cwd()), await realpath(dirname(dest)))
    if (!isAbsolute(dir) && dir.split(sep)[0] !== '..')
      throw Error('Keep exports outside the project')
    await writeFile(dest, png, { flag: 'wx', mode: 0o600 })
  }
  console.log(
    JSON.stringify({
      revision,
      width,
      height,
      density,
      format,
      hasAlpha,
      space,
      bytes: png.byteLength,
    }),
  )
}
main().catch(() => {
  console.error('Check the art revision, format and unused private destination')
  process.exitCode = 1
})
