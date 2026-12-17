import { auth } from '@/auth'
import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/apiAuth'

export async function GET() {
  const authz = await requireAdmin()
  if (!authz.ok) return authz.error

  const session = await auth()
  return NextResponse.json({ session })
}
