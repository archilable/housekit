import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { ids } = await req.json().catch(() => ({})) as { ids?: unknown }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 1000 || !ids.every((id) => typeof id === 'string')) {
    return NextResponse.json({ error: 'invalid ids' }, { status: 400 })
  }
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: 'duplicate ids' }, { status: 400 })
  }

  // 모든 설비가 존재하고, 각 설비가 속한 집에 접근 권한이 있는지 확인
  const items = await prisma.inventory.findMany({
    where: { id: { in: ids as string[] } },
    select: { id: true, houseId: true },
  })
  if (items.length !== ids.length) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const houseIds = Array.from(new Set(items.map((item) => item.houseId)))
  for (const houseId of houseIds) {
    const denied = await requireHouseAccess(authz.userId, houseId)
    if (denied) return denied
  }

  await Promise.all((ids as string[]).map((id, i) => prisma.inventory.update({ where: { id }, data: { sortOrder: i } })))
  return NextResponse.json({ ok: true })
}
