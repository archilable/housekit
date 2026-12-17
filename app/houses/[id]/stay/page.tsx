import { auth } from '@/auth'
import { prisma } from '@/lib/db'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import BackHomeButtons from '@/app/components/BackHomeButtons'
import StayChart from '@/app/components/StayChart'
import StayMetricForm, { type StayRow } from '@/app/components/StayMetricForm'
import { averageOccupancy, formatKRWFull, monthLong, shiftMonth, thisMonthString } from '@/lib/stay'

export const dynamic = 'force-dynamic'

function getMonthOptions(count = 24) {
  const start = thisMonthString()
  return Array.from({ length: count }, (_, i) => shiftMonth(start, -i))
}

export default async function HouseStayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const session = await auth()
  const userId = session?.user?.id
  if (!userId) redirect('/login')

  const house = await prisma.house.findUnique({
    where: { id },
    select: { id: true, address: true, addressDetail: true, houseType: true, userId: true },
  })
  if (!house) notFound()

  if (house.userId !== userId) {
    const access = await prisma.houseAccess.findUnique({
      where: { houseId_userId: { houseId: id, userId } },
      select: { id: true },
    })
    if (!access) notFound()
  }

  let metrics: StayRow[] = []
  let tableReady = true
  try {
    const rows = await prisma.stayMetric.findMany({
      where: { houseId: id },
      orderBy: { month: 'desc' },
      take: 36,
    })
    metrics = rows.map(r => ({
      id: r.id,
      month: r.month,
      revenue: r.revenue,
      occupancyRate: r.occupancyRate,
      nightsBooked: r.nightsBooked,
      notes: r.notes,
    }))
  } catch {
    tableReady = false
  }

  const thisMonth = thisMonthString()
  const prevMonth = shiftMonth(thisMonth, -1)
  const thisRow = metrics.find(m => m.month === thisMonth)
  const prevRow = metrics.find(m => m.month === prevMonth)
  const diff = thisRow && prevRow ? thisRow.revenue - prevRow.revenue : null
  const last6 = metrics.filter(m => m.month >= shiftMonth(thisMonth, -5))
  const avg6 = averageOccupancy(last6)
  const last12 = metrics.filter(m => m.month >= shiftMonth(thisMonth, -11))
  const revenue12 = last12.reduce((sum, m) => sum + m.revenue, 0)

  return (
    <div style={{ padding: '20px 16px 40px', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: 24 }}>
        <BackHomeButtons houseId={id} />
        <p style={{ fontSize: 13, color: '#555', marginTop: 14 }}>{house.address}{house.addressDetail ? `, ${house.addressDetail}` : ''}</p>
        <h1 style={{ fontSize: 22, fontWeight: 500, marginTop: 4 }}>스테이 매출 · 예약률</h1>
        <p style={{ fontSize: 14, color: '#555', marginTop: 6 }}>월별 매출과 예약률을 기록하면 분석 화면에 그래프로 보여드려요</p>
      </div>

      {!tableReady ? (
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 24, textAlign: 'center', color: '#555' }}>
          <i className="ti ti-database-off" style={{ fontSize: 30, display: 'block', marginBottom: 8 }} />
          <p style={{ fontSize: 15, marginBottom: 4 }}>스테이 기록을 아직 불러올 수 없어요</p>
          <p style={{ fontSize: 13, color: '#444' }}>DB에 StayMetric 테이블이 준비되면 자동으로 표시돼요</p>
        </div>
      ) : (
        <>
          {/* 요약 */}
          <div style={{ background: 'linear-gradient(135deg, #0d1a2e 0%, #111828 100%)', border: '0.5px solid #1e3a5f', borderRadius: 20, padding: 20, marginBottom: 16 }}>
            <p style={{ fontSize: 13, color: '#60a5fa', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 10 }}>
              {monthLong(thisMonth)} 매출
            </p>
            {thisRow ? (
              <>
                <p style={{ fontSize: 32, fontWeight: 700, color: '#fff', letterSpacing: -1, marginBottom: 4 }}>{formatKRWFull(thisRow.revenue)}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }}>
                  <div>
                    {diff != null && (
                      <p style={{ fontSize: 14, color: diff >= 0 ? '#34d399' : '#f87171' }}>
                        전월 대비 {diff >= 0 ? '▲ +' : '▼ '}{formatKRWFull(Math.abs(diff))}
                      </p>
                    )}
                    {diff == null && <p style={{ fontSize: 14, color: '#555' }}>전월 기록이 없어 비교할 수 없어요</p>}
                  </div>
                  {thisRow.occupancyRate != null && (
                    <div style={{ textAlign: 'right' }}>
                      <p style={{ fontSize: 13, color: '#555', marginBottom: 2 }}>예약률</p>
                      <p style={{ fontSize: 20, fontWeight: 600, color: '#60a5fa' }}>{Math.round(thisRow.occupancyRate)}%</p>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <p style={{ fontSize: 17, color: '#888' }}>이번달 기록이 없어요</p>
                <span style={{ fontSize: 14, color: '#60a5fa' }}>아래에서 입력 →</span>
              </div>
            )}
          </div>

          {/* 6개월 · 12개월 요약 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
            <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
              <p style={{ fontSize: 13, color: '#555', marginBottom: 6 }}>12개월 누적 매출</p>
              <p style={{ fontSize: 19, fontWeight: 600, color: '#fbbf24' }}>{last12.length > 0 ? formatKRWFull(revenue12) : '—'}</p>
            </div>
            <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
              <p style={{ fontSize: 13, color: '#555', marginBottom: 6 }}>6개월 평균 예약률</p>
              <p style={{ fontSize: 19, fontWeight: 600, color: avg6 != null ? '#60a5fa' : '#333' }}>
                {avg6 != null ? `${Math.round(avg6)}%` : '—'}
              </p>
            </div>
          </div>

          {/* 차트 */}
          {metrics.length > 0 ? (
            <StayChart data={metrics} thisMonth={thisMonth} defaultWindow={12} />
          ) : (
            <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 24, textAlign: 'center', color: '#555', marginBottom: 10 }}>
              <i className="ti ti-chart-histogram" style={{ fontSize: 30, display: 'block', marginBottom: 8 }} />
              <p style={{ fontSize: 15 }}>아직 기록이 없어요. 첫 달을 입력해 보세요</p>
            </div>
          )}

          {/* 입력 · 관리 */}
          <div style={{ marginTop: 24 }}>
            <p style={{ fontSize: 13, color: '#444', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>기록 입력 · 관리</p>
            <StayMetricForm houseId={id} months={getMonthOptions()} initial={metrics} thisMonth={thisMonth} />
          </div>

          <Link href="/analytics" style={{ display: 'block', textAlign: 'center', marginTop: 28, fontSize: 15, color: '#60a5fa', textDecoration: 'none' }}>
            분석 화면에서 그래프 보기 →
          </Link>
        </>
      )}
    </div>
  )
}
