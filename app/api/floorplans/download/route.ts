import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUser, requireHouseAccess } from '@/lib/apiAuth'

export async function GET(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const url = req.nextUrl.searchParams.get('url')
  const name = req.nextUrl.searchParams.get('name') ?? 'download'
  if (!url) return new NextResponse('missing url', { status: 400 })

  // 등록된 도면 중 내가 접근할 수 있는 집의 파일만 내려받는다
  const fp = await prisma.floorPlan.findFirst({ where: { url }, select: { houseId: true } })
  if (!fp) return new NextResponse('not found', { status: 404 })

  const denied = await requireHouseAccess(authz.userId, fp.houseId)
  if (denied) return denied

  const res = await fetch(url)
  if (!res.ok) return new NextResponse('fetch failed', { status: 502 })

  const contentType = res.headers.get('content-type') ?? 'application/octet-stream'
  const blob = await res.arrayBuffer()

  return new NextResponse(blob, {
    headers: {
      'content-type': contentType,
      'content-disposition': `attachment; filename="${encodeURIComponent(name)}"`,
    },
  })
}
