import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const record = await prisma.doctorHistory.findUnique({
    where: { id },
    select: { houseId: true, imageBase64: true },
  })
  if (!record) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, record.houseId)
  if (denied) return denied

  return NextResponse.json({ imageBase64: record.imageBase64 ?? null })
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const existing = await prisma.doctorHistory.findUnique({ where: { id }, select: { houseId: true } })
  if (!existing) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, existing.houseId)
  if (denied) return denied

  const { resolved } = await req.json().catch(() => ({ resolved: true }))
  const updated = await prisma.doctorHistory.update({
    where: { id },
    data: { resolved, resolvedAt: resolved ? new Date() : null },
  })
  return NextResponse.json({ ok: true, resolvedAt: updated.resolvedAt })
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const existing = await prisma.doctorHistory.findUnique({ where: { id }, select: { houseId: true } })
  if (!existing) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const denied = await requireHouseAccess(authz.userId, existing.houseId)
  if (denied) return denied

  await prisma.doctorHistory.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
