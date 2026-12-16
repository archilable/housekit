import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from './db'
import { checkHouseAccess } from './houseAccess'

export type AuthResult =
  | { ok: true; userId: string; error: null }
  | { ok: false; userId: null; error: NextResponse }

function unauthorized() {
  return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
}

/** 로그인 세션 확인 — 세션이 없으면 401 응답을 돌려준다. */
export async function requireUser(): Promise<AuthResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, userId: null, error: unauthorized() }
  return { ok: true, userId, error: null }
}

/** 관리자 확인 — 로그인하지 않았으면 401, isAdmin이 아니면 403. */
export async function requireAdmin(): Promise<AuthResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, userId: null, error: unauthorized() }
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } })
  if (!me?.isAdmin) {
    return { ok: false, userId: null, error: NextResponse.json({ error: 'forbidden' }, { status: 403 }) }
  }
  return { ok: true, userId, error: null }
}

/**
 * 집 접근 권한(소유자 또는 HouseAccess) 확인.
 * 통과하면 null, 아니면 404/403 응답을 돌려준다.
 */
export async function requireHouseAccess(
  userId: string,
  houseId: string | null | undefined,
): Promise<NextResponse | null> {
  if (!houseId) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const access = await checkHouseAccess(userId, houseId)
  if (access === 'not_found') return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (access === 'forbidden') return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  return null
}

/** `floorplans/{houseId}/{id}.{ext}` 경로에서 houseId를 뽑아낸다. 형식이 다르면 null. */
export function houseIdFromFloorplanPath(pathname: unknown): string | null {
  if (typeof pathname !== 'string') return null
  const parts = pathname.replace(/^\/+/, '').split('/')
  if (parts.length < 2 || parts[0] !== 'floorplans' || !parts[1]) return null
  return parts[1]
}
