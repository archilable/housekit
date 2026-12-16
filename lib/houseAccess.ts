import { prisma } from './db'

/**
 * 집에 대한 접근 권한 확인.
 * - 소유자(userId 일치) 또는 HouseAccess(공유받은 사용자)면 'ok'
 * - 집이 없으면 'not_found', 권한이 없으면 'forbidden'
 */
export async function checkHouseAccess(userId: string, houseId: string): Promise<'ok' | 'not_found' | 'forbidden'> {
  const house = await prisma.house.findUnique({ where: { id: houseId }, select: { userId: true } })
  if (!house) return 'not_found'
  if (house.userId === userId) return 'ok'
  const access = await prisma.houseAccess.findUnique({
    where: { houseId_userId: { houseId, userId } },
    select: { id: true },
  })
  return access ? 'ok' : 'forbidden'
}
