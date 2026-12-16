import { NextRequest, NextResponse } from 'next/server'
import { getHousePageData } from '@/lib/houseData'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const denied = await requireHouseAccess(authz.userId, id)
  if (denied) return denied

  const data = await getHousePageData(id)
  if (!data) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(data)
}
