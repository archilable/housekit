import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const denied = await requireHouseAccess(authz.userId, id)
  if (denied) return denied

  const floorPlans = await prisma.floorPlan.findMany({
    where: { houseId: id },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json(floorPlans)
}
