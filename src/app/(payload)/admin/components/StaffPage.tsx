import config from '@payload-config'
import { RootPage, generatePageMetadata } from '@payloadcms/next/views'
import { getSafeRedirect } from 'payload/shared'
import { connection } from 'next/server'
import { mfaEnabled } from '@/auth/staffMfa'
import { importMap } from '../importMap'
import { StaffLoginForm } from './StaffLoginForm'

export type StaffPageQuery = Promise<Record<string, string | string[]>>

function route(token?: string) {
  return Promise.resolve({ segments: token === undefined ? ['login'] : ['reset', token] })
}

export function staffMetadata(searchParams: StaffPageQuery, token?: string) {
  return generatePageMetadata({ config, params: route(token), searchParams })
}

export async function staffPage(searchParams: StaffPageQuery, token?: string) {
  await connection()
  if (!mfaEnabled()) return RootPage({ config, params: route(token), searchParams, importMap })
  const destination = getSafeRedirect({
    fallbackTo: '/admin',
    redirectTo: (await searchParams).redirect,
  })
  return <StaffLoginForm token={token} redirect={destination} />
}
