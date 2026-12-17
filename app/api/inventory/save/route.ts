import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { invalidateHouseCache } from '@/lib/houseData'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

// POST — 설비 신규 생성
export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  try {
    const body = await req.json()
    const { houseId, category, name, brand, model, installedAt, warrantyMonths, notes,
      contactName, contactPhone, contactCompany, contactImageBase64 } = body

    if (!houseId) return NextResponse.json({ error: 'houseId required' }, { status: 400 })

    const denied = await requireHouseAccess(authz.userId, houseId)
    if (denied) return denied

    const item = await prisma.inventory.create({
      data: {
        houseId,
        category,
        name,
        brand: brand || null,
        model: model || null,
        installedAt: installedAt ? new Date(installedAt) : null,
        warrantyMonths: warrantyMonths ? parseInt(warrantyMonths) : null,
        notes: notes || null,
        contactName: contactName || null,
        contactPhone: contactPhone || null,
        contactCompany: contactCompany || null,
        contactImageBase64: contactImageBase64 || null,
      },
    })

    invalidateHouseCache(houseId)
    return NextResponse.json({ ok: true, id: item.id })
  } catch (e: any) {
    console.error('[inventory/save POST]', e)
    return NextResponse.json({ error: e?.message ?? 'unknown' }, { status: 500 })
  }
}

// PATCH — 설비 수정
export async function PATCH(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  try {
    const body = await req.json()
    const { inventoryId, category, name, brand, model, installedAt, warrantyMonths, notes,
      contactName, contactPhone, contactCompany, contactImageBase64 } = body

    if (!inventoryId) return NextResponse.json({ error: 'inventoryId required' }, { status: 400 })

    const existing = await prisma.inventory.findUnique({ where: { id: inventoryId }, select: { houseId: true } })
    if (!existing) return NextResponse.json({ error: 'not_found' }, { status: 404 })

    const denied = await requireHouseAccess(authz.userId, existing.houseId)
    if (denied) return denied

    await prisma.inventory.update({
      where: { id: inventoryId },
      data: {
        category,
        name,
        brand: brand || null,
        model: model || null,
        installedAt: installedAt ? new Date(installedAt) : null,
        warrantyMonths: warrantyMonths ? parseInt(warrantyMonths) : null,
        notes: notes || null,
        contactName: contactName || null,
        contactPhone: contactPhone || null,
        contactCompany: contactCompany || null,
        contactImageBase64: contactImageBase64 || null,
      },
    })

    invalidateHouseCache(existing.houseId)
    fetch(`${req.nextUrl.origin}/houses/${existing.houseId}`).catch(() => {})
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('[inventory/save PATCH]', e)
    return NextResponse.json({ error: e?.message ?? 'unknown' }, { status: 500 })
  }
}
