import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { ids } = await req.json().catch(() => ({})) as { ids?: unknown }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || !ids.every((id) => typeof id === 'string')) {
    return NextResponse.json({ error: 'invalid ids' }, { status: 400 })
  }
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: 'duplicate ids' }, { status: 400 })
  }

  // 모든 집이 존재하고 내 소유인지 확인
  const houses = await prisma.house.findMany({
    where: { id: { in: ids as string[] } },
    select: { id: true, userId: true },
  })
  if (houses.length !== ids.length) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (houses.some((h) => h.userId !== authz.userId)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  await Promise.all((ids as string[]).map((id, i) => prisma.house.update({ where: { id }, data: { sortOrder: i } })))
  return NextResponse.json({ ok: true })
}
