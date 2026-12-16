import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const history = await prisma.history.findUnique({ where: { id }, select: { houseId: true } })
  if (!history) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, history.houseId)
  if (denied) return denied

  const images = await prisma.historyImage.findMany({
    where: { historyId: id },
    orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }],
    select: { type: true, imageBase64: true, sortOrder: true },
  })
  return NextResponse.json({ images })
}
