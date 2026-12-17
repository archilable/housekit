import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { houseId, name, url, fileType, fileSize } = await req.json()
  if (!houseId || !name || !url) return NextResponse.json({ error: 'missing fields' }, { status: 400 })

  const denied = await requireHouseAccess(authz.userId, houseId)
  if (denied) return denied

  const fp = await prisma.floorPlan.create({
    data: { houseId, name, url, fileType: fileType ?? 'image', fileSize: fileSize ?? 0 },
  })

  return NextResponse.json(fp)
}
