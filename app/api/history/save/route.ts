import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { invalidateHouseCache } from '@/lib/houseData'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

// POST /api/history/save — 메타데이터만 저장 (이미지 제외), historyId 반환
export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  try {
    const body = await req.json()
    const {
      houseId, inventoryId, category, title, description,
      cost, doneAt,
      contactName, contactPhone, contactCompany, contactImageBase64,
      hasEstimate, hasContract,
    } = body

    if (!houseId) return NextResponse.json({ error: 'houseId required' }, { status: 400 })

    const denied = await requireHouseAccess(authz.userId, houseId)
    if (denied) return denied

    if (inventoryId) {
      const inventory = await prisma.inventory.findUnique({ where: { id: inventoryId }, select: { houseId: true } })
      if (!inventory || inventory.houseId !== houseId) {
        return NextResponse.json({ error: 'invalid inventory' }, { status: 400 })
      }
    }

    console.log(`[history/save] houseId=${houseId} hasEst=${hasEstimate} hasCon=${hasContract}`)

    const history = await prisma.history.create({
      data: {
        houseId,
        inventoryId: inventoryId || null,
        category,
        title,
        description: description || null,
        company: null,
        cost: cost ? parseInt(cost) : null,
        doneAt: new Date(doneAt),
        contactName: contactName || null,
        contactPhone: contactPhone || null,
        contactCompany: contactCompany || null,
        contactImageBase64: contactImageBase64 || null,
        hasEstimate: !!hasEstimate,
        hasContract: !!hasContract,
      },
    })

    // revalidatePath: DB 따뜻한 저장 직후 호출 → 다음 방문 시 빠른 재생성
    invalidateHouseCache(houseId)
    return NextResponse.json({ ok: true, historyId: history.id })
  } catch (e: any) {
    console.error('[history/save] error:', e)
    return NextResponse.json({ error: e?.message ?? 'unknown error' }, { status: 500 })
  }
}

// PATCH /api/history/save — 이미지 한 장 추가
export async function PATCH(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  try {
    const { historyId, type, imageBase64, sortOrder } = await req.json()
    if (!historyId) return NextResponse.json({ error: 'historyId required' }, { status: 400 })

    const history = await prisma.history.findUnique({ where: { id: historyId }, select: { houseId: true } })
    if (!history) return NextResponse.json({ error: 'not_found' }, { status: 404 })

    const denied = await requireHouseAccess(authz.userId, history.houseId)
    if (denied) return denied

    console.log(`[history/save PATCH] historyId=${historyId} type=${type} sortOrder=${sortOrder} len=${imageBase64?.length}`)

    await prisma.historyImage.create({
      data: { historyId, type, imageBase64, sortOrder },
    })

    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('[history/save PATCH] error:', e)
    return NextResponse.json({ error: e?.message ?? 'unknown error' }, { status: 500 })
  }
}
