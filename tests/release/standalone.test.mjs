import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { verifyCredentialUnit, verifyUnit } from '../../scripts/check-standalone.mjs'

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
      const template = await readFile(
        new URL('../../infra/ansible/templates/40-sops.conf.j2', import.meta.url),
        'utf8',
      )
      verifyCredentialUnit(template, service)
      for (const broken of [
        template.replace('--dns-result-order=ipv4first ', ''),
        template.replace('ipv4first', 'verbatim'),
        template.replace(/^ExecStart=\r?\n/m, ''),
        template.replace('EnvironmentFile=', 'EnvironmentFile=/etc/other/.env'),
        template.replace('credentials-{{ release_service }}', 'credentials-wrong'),
        template + '\nEnvironment=HOSTNAME=0.0.0.0',
        template + '\nExecStartPre=',
      ])
        assert.throws(() => verifyCredentialUnit(broken, service), /Unexpected credential service/)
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
