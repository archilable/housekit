import { prisma } from '@/lib/db'
import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/apiAuth'

export async function GET() {
  const authz = await requireAdmin()
  if (!authz.ok) return authz.error

  const accounts = await prisma.account.findMany({
    where: { userId: authz.userId },
    select: { provider: true, providerAccountId: true },
  })
  return NextResponse.json({ userId: authz.userId, accounts })
}
