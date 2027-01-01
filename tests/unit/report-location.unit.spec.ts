import { expect, it } from 'vitest'
import { publicLocation, reviewKind } from '@/report/location'

it('EU-10 accepts public URLs on either publication without looking them up', () => {
  for (const host of [
    'sealife.info',
    'www.sealife.info',
    'sealrescue.info',
    'www.sealrescue.info',
  ]) {
    for (const suffix of [
      '/en',
      '/ru/',
      '/en/rescue-centers/test-slug',
      '/ru/my-article#sources',
      '/de/terms',
      '/games/seal-run-v1/index.html',
    ]) {
      expect(publicLocation('https://' + host + suffix)).toBe(true)
    }
  }
  expect(reviewKind('site-appeal')).toBe('appeal')
  expect(reviewKind('site-notice')).toBe('notice')
  expect(reviewKind('rescue-centers')).toBeNull()
})

it('rejects private paths, parameters, user identifiers, email, oversized URLs and lookalike domains', () => {
  for (const bad of [
    false,
    {},
    null,
    'https://',
    'javascript:alert(1)',
    'http://sealife.info/ru',
    'https://sealife.info.test/ru',
    'https://me@sealife.info/en',
    'https://sealrescue.info:8080/en',
    ...[
      '/admin',
      '/api/users',
      '/de/news',
      '/ru/../en',
      '/en/%40',
      '/en/a@b',
      '/ru/my-article?a=1',
      '/en?',
      '/ru/#a?b',
      '/en/a\n',
      '/en/abc#%40',
      '/en/' + 'b'.repeat(499),
    ].map((s) => 'https://sealife.info' + s),
  ]) {
    expect(publicLocation(bad), String(bad)).toBe(false)
  }
})
