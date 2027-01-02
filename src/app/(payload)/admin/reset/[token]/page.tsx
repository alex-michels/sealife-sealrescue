import { staffMetadata, staffPage, type StaffPageQuery } from '../../components/StaffPage'

type Args = { params: Promise<{ token: string }>; searchParams: StaffPageQuery }

export async function generateMetadata({ params, searchParams }: Args) {
  return staffMetadata(searchParams, (await params).token)
}
export default async function ResetPassword({ params, searchParams }: Args) {
  return staffPage(searchParams, (await params).token)
}
