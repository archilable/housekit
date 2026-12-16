import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { auth } from '@/auth'
import { checkHouseAccess } from '@/lib/houseAccess'
import { isValidMonth } from '@/lib/stay'

export const dynamic = 'force-dynamic'

interface ParsedItem {
  houseId: string
  month: string
  revenue: number
  occupancyRate: number | null
  nightsBooked: number | null
  notes: string | null
}

const MAX_ITEMS = 120

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const digits = value.replace(/[^0-9.-]/g, '')
    if (!digits) return null
    const n = Number(digits)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** 단일 항목 검증 — 실패 시 에러 메시지 문자열 반환 */
function parseItem(raw: unknown, fallbackHouseId?: string): { item?: ParsedItem; error?: string } {
  if (!raw || typeof raw !== 'object') return { error: '항목 형식이 올바르지 않습니다' }
  const r = raw as Record<string, unknown>

  const houseId = typeof r.houseId === 'string' && r.houseId ? r.houseId : fallbackHouseId
  if (!houseId) return { error: 'houseId가 필요합니다' }

  if (!isValidMonth(r.month)) return { error: `month는 YYYY-MM 형식이어야 합니다 (받은 값: ${String(r.month)})` }
  const month = r.month

  const revenue = toNumber(r.revenue)
  if (revenue === null) return { error: `${month}: revenue(매출)가 필요합니다` }
  if (revenue < 0) return { error: `${month}: 매출은 0원 이상이어야 합니다` }
  if (!Number.isInteger(revenue)) return { error: `${month}: 매출은 원 단위 정수로 입력해 주세요` }

  const occupancyRate = toNumber(r.occupancyRate)
  if (occupancyRate !== null && (occupancyRate < 0 || occupancyRate > 100)) {
    return { error: `${month}: 예약률은 0~100 사이여야 합니다` }
  }

  const nightsBooked = toNumber(r.nightsBooked)
  if (nightsBooked !== null) {
    if (!Number.isInteger(nightsBooked) || nightsBooked < 0 || nightsBooked > 31) {
      return { error: `${month}: 숙박일수는 0~31 사이 정수여야 합니다` }
    }
  }

  const notesRaw = typeof r.notes === 'string' ? r.notes.trim() : null

  return {
    item: {
      houseId,
      month,
      revenue,
      occupancyRate,
      nightsBooked,
      notes: notesRaw ? notesRaw.slice(0, 500) : null,
    },
  }
}

/**
 * POST /api/stay-metric
 *  - 단일: { houseId, month, revenue, occupancyRate?, nightsBooked?, notes? }
 *  - 벌크: { items: [...] } 또는 [...] (각 항목에 houseId 필요, 공통 houseId는 상위에서 상속)
 */
export async function POST(req: Request) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON 본문을 읽을 수 없습니다' }, { status: 400 })
  }

  let raws: unknown[]
  let fallbackHouseId: string | undefined
  if (Array.isArray(body)) {
    raws = body
  } else if (body && typeof body === 'object' && Array.isArray((body as Record<string, unknown>).items)) {
    const b = body as Record<string, unknown>
    fallbackHouseId = typeof b.houseId === 'string' ? b.houseId : undefined
    raws = b.items as unknown[]
  } else {
    raws = [body]
  }

  if (raws.length === 0) return NextResponse.json({ error: '입력할 항목이 없습니다' }, { status: 400 })
  if (raws.length > MAX_ITEMS) return NextResponse.json({ error: `한 번에 ${MAX_ITEMS}건까지 저장할 수 있습니다` }, { status: 400 })

  const items: ParsedItem[] = []
  for (let i = 0; i < raws.length; i++) {
    const { item, error } = parseItem(raws[i], fallbackHouseId)
    if (!item) {
      const prefix = raws.length > 1 ? `${i + 1}번째 항목: ` : ''
      return NextResponse.json({ error: prefix + (error ?? '잘못된 입력입니다') }, { status: 400 })
    }
    items.push(item)
  }

  // 집 접근 권한 확인 (소유자 또는 공유받은 사용자)
  const houseIds = Array.from(new Set(items.map(i => i.houseId)))
  for (const houseId of houseIds) {
    const access = await checkHouseAccess(userId, houseId)
    if (access === 'not_found') return NextResponse.json({ error: '집을 찾을 수 없습니다' }, { status: 404 })
    if (access === 'forbidden') return NextResponse.json({ error: '이 집의 스테이 데이터를 수정할 권한이 없습니다' }, { status: 403 })
  }

  const saved = []
  for (const item of items) {
    const record = await prisma.stayMetric.upsert({
      where: { houseId_month: { houseId: item.houseId, month: item.month } },
      create: item,
      update: {
        revenue: item.revenue,
        occupancyRate: item.occupancyRate,
        nightsBooked: item.nightsBooked,
        notes: item.notes,
      },
    })
    saved.push({ id: record.id, houseId: record.houseId, month: record.month })
  }

  for (const houseId of houseIds) {
    revalidatePath(`/houses/${houseId}/stay`)
    revalidatePath(`/houses/${houseId}`)
  }
  revalidatePath('/analytics')

  return NextResponse.json({ ok: true, count: saved.length, items: saved })
}
