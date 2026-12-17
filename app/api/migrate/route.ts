import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireAdmin } from '@/lib/apiAuth'

export async function POST() {
  const authz = await requireAdmin()
  if (!authz.ok) return authz.error

  await prisma.$executeRawUnsafe(
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastSeenAt" DATETIME`
  )
  return NextResponse.json({ ok: true })
}
