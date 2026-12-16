import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { auth } from '@/auth'
import { checkHouseAccess } from '@/lib/houseAccess'

export const dynamic = 'force-dynamic'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 })

  const { id } = await params

  const metric = await prisma.stayMetric.findUnique({ where: { id }, select: { id: true, houseId: true, month: true } })
  if (!metric) return NextResponse.json({ error: '기록을 찾을 수 없습니다' }, { status: 404 })

  const access = await checkHouseAccess(userId, metric.houseId)
  if (access === 'forbidden') return NextResponse.json({ error: '삭제할 권한이 없습니다' }, { status: 403 })

  await prisma.stayMetric.delete({ where: { id: metric.id } })

  revalidatePath(`/houses/${metric.houseId}/stay`)
  revalidatePath(`/houses/${metric.houseId}`)
  revalidatePath('/analytics')

  return NextResponse.json({ ok: true, month: metric.month })
}
