import { getPayload } from 'payload'
import config from '@payload-config'
import { searchPost } from '@/search/public'

export async function POST(request: Request) {
  return searchPost(request, () => getPayload({ config }))
}
