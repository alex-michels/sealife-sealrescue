import { staffMetadata, staffPage, type StaffPageQuery } from '../components/StaffPage'

type Args = { searchParams: StaffPageQuery }

export const generateMetadata = ({ searchParams }: Args) => staffMetadata(searchParams)
export default function Login({ searchParams }: Args) {
  return staffPage(searchParams)
}
