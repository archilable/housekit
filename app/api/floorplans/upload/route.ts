import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { checkHouseAccess } from '@/lib/houseAccess'
import { requireUser, houseIdFromFloorplanPath } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.error

  const body = (await req.json()) as HandleUploadBody

  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const pathHouseId = houseIdFromFloorplanPath(pathname)
        if (!pathHouseId) throw new Error('invalid pathname')

        const access = await checkHouseAccess(authz.userId, pathHouseId)
        if (access !== 'ok') throw new Error(access === 'not_found' ? 'house not found' : 'forbidden')

        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],
          maximumSizeInBytes: 20 * 1024 * 1024,
          tokenPayload: clientPayload ?? '',
        }
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const { houseId, name } = JSON.parse(tokenPayload ?? '{}')
        if (!houseId || !name) return
        if (houseId !== houseIdFromFloorplanPath(blob.pathname)) return

        const ext = blob.pathname.split('.').pop()?.toLowerCase() ?? ''
        const fileType = ext === 'pdf' ? 'pdf' : 'image'

        await prisma.floorPlan.create({
          data: {
            houseId,
            name,
            url: blob.url,
            fileType,
            fileSize: 0,
          },
        })
      },
    })
    return NextResponse.json(json)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 400 })
  }
}
