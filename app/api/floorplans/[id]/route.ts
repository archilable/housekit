import { NextRequest, NextResponse } from 'next/server'
import { del } from '@vercel/blob'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const fp = await prisma.floorPlan.findUnique({ where: { id } })
  if (!fp) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, fp.houseId)
  if (denied) return denied

  await del(fp.url)
  await prisma.floorPlan.delete({ where: { id } })

  return NextResponse.json({ ok: true })
}
