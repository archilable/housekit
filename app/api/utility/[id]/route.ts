import { prisma } from '@/lib/db'
import { NextResponse } from 'next/server'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const utility = await prisma.utility.findUnique({ where: { id }, select: { houseId: true } })
  if (!utility) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, utility.houseId)
  if (denied) return denied

  await prisma.utility.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
