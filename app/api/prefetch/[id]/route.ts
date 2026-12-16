import { NextRequest, NextResponse } from 'next/server'
import { getHousePageData } from '@/lib/houseData'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

// 목록 페이지에서 호출 — 인메모리 캐시를 미리 채워서 대시보드 로드 속도 향상
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { id } = await params
  const denied = await requireHouseAccess(authz.userId, id)
  if (denied) return denied

  await getHousePageData(id)
  return NextResponse.json({ ok: true })
}
