import { z } from 'zod'
import { checkDelivery } from '../src/media/deliveryProbe'

const params = z
  .tuple([z.uuid(), z.coerce.number().int().min(1).max(2400)])
  .safeParse(process.argv.slice(2))

if (!params.success) {
  console.error('Supply one public test image key and the original stored width.')
  process.exitCode = 1
} else {
  const [key, originalWidth] = params.data
  for await (const { host, width, format, status, elapsed } of checkDelivery(
    key,
    originalWidth,
    fetch,
  )) {
    if (status === 'OK') console.log(host, width, format, status, elapsed, 'ms')
    else {
      console.error(host, width, format, status)
      process.exitCode = 1
    }
  }
}
