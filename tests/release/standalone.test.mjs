import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { verifyUnit } from '../../scripts/check-standalone.mjs'

for (const [service, port] of [
  ['sealife', 3000],
  ['sealife-qa', 3001],
]) {
  test(
    'M0-T02 · ' + service + ' keeps the Next rewrite on the expected IPv4 loopback port',
    async () => {
      const unit = await readFile(
        new URL('../../deploy/' + service + '.service', import.meta.url),
        'utf8',
      )
      verifyUnit(unit, port)
      for (const broken of [
        unit.replace('HOSTNAME=localhost', 'HOSTNAME=127.0.0.1'),
        unit.replace('HOSTNAME=localhost', 'HOSTNAME=0.0.0.0'),
        unit.replace('PORT=' + port, 'PORT=3002'),
        unit.replace('ExecStartPre=', '# omitted '),
        unit.replace('ipv4first server.js', 'verbatim server.js'),
        unit + '\nEnvironment=HOSTNAME=::',
      ])
        assert.throws(() => verifyUnit(broken, port), /Unexpected service setting/)
    },
  )
}
