import { NextRequest, NextResponse } from 'next/server'
import { issueSignedToken, presignUrl } from '@vercel/blob'
import { requireUser, requireHouseAccess, houseIdFromFloorplanPath } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const { pathname, contentType } = await req.json()
  if (!pathname) return NextResponse.json({ error: 'pathname required' }, { status: 400 })

  const houseId = houseIdFromFloorplanPath(pathname)
  if (!houseId) return NextResponse.json({ error: 'invalid pathname' }, { status: 400 })

  const denied = await requireHouseAccess(authz.userId, houseId)
  if (denied) return denied

  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
  const types = contentType && allowed.includes(contentType) ? [contentType] : allowed

  const signedToken = await issueSignedToken({
    operations: ['put'],
    pathname,
    maximumSizeInBytes: 20 * 1024 * 1024,
    allowedContentTypes: types,
  })

  const { presignedUrl: url } = await presignUrl(signedToken, {
    operation: 'put',
    access: 'public',
    pathname,
  })

  return NextResponse.json({ presignedUrl: url })
}
