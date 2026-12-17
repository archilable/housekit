import { auth } from '@/auth'
import { prisma } from '@/lib/db'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import BackHomeButtons from '@/app/components/BackHomeButtons'
import StayWindowPanel from '@/app/components/StayWindowPanel'
import StayMetricForm, { type StayRow } from '@/app/components/StayMetricForm'
import HouseWebVisitorsCard from '@/app/components/HouseWebVisitorsCard'
import { formatKRWFull, isValidMonth, monthLong, monthSeries, shiftMonth, thisMonthString } from '@/lib/stay'
import { summarizeWebSiteMonths, webSiteForHouse, type WebSiteMonthPoint } from '@/lib/web'

export const dynamic = 'force-dynamic'

// 5년 기록을 관리 화면에서도 입력·조회할 수 있게 60개월(이번 달 포함)
function getMonthOptions(count = 60) {
  const start = thisMonthString()
  return Array.from({ length: count }, (_, i) => shiftMonth(start, -i))
}

export default async function HouseStayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ month?: string | string[] }>
}) {
  const { id } = await params
  const sp = await searchParams
  const rawMonth = Array.isArray(sp.month) ? sp.month[0] : sp.month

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
      take: 120,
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

  // 월 선택 — 60개월(2022-01~이번 달) 밖의 값은 무시하고 이번 달로
  const monthOptions = getMonthOptions()
  const selectedMonth = isValidMonth(rawMonth) && monthOptions.includes(rawMonth) ? rawMonth : thisMonth

  // 연도별 묶음 — monthOptions가 최신순이라 연도 키도 최신순(2026…2022)으로 만들어진다
  const monthsByYear = new Map<string, string[]>()
  for (const month of monthOptions) {
    const year = month.slice(0, 4)
    const bucket = monthsByYear.get(year)
    if (bucket) bucket.push(month)
    else monthsByYear.set(year, [month])
  }
  const years = [...monthsByYear.keys()]
  const selectedYear = selectedMonth.slice(0, 4)
  const selectedYearMonths = monthsByYear.get(selectedYear) ?? [selectedMonth]

  const prevMonth = shiftMonth(selectedMonth, -1)
  const thisRow = metrics.find(m => m.month === selectedMonth)
  const prevRow = metrics.find(m => m.month === prevMonth)
  const diff = thisRow && prevRow ? thisRow.revenue - prevRow.revenue : null

  // 웹 방문자 — 주소로 아임웹 사이트가 연결된 숙소만. 테이블이 없거나 조회에 실패해도 스테이 화면은 그대로.
  const webSite = webSiteForHouse(house.address, house.addressDetail)
  const trendMonths = webSite ? monthSeries(selectedMonth, 6) : []
  let webPoint: WebSiteMonthPoint | null = null
  let webPrev: WebSiteMonthPoint | null = null
  let webTrend: WebSiteMonthPoint[] = []
  let webReady = true
  if (webSite) {
    try {
      const webRows = await prisma.webMetric.findMany({
        where: {
          siteKey: webSite.key,
          date: { gte: `${trendMonths[0]}-01`, lte: `${selectedMonth}-31` },
        },
        select: { siteKey: true, date: true, visitors: true, pageViews: true },
      })
      const byMonth = summarizeWebSiteMonths(webSite.key, webRows)
      webPoint = byMonth.get(selectedMonth) ?? null
      webPrev = byMonth.get(prevMonth) ?? null
      webTrend = trendMonths.map(m => byMonth.get(m) ?? { month: m, visitors: 0, pageViews: 0, days: 0, lastDay: null })
    } catch {
      webReady = false
    }
  }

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
          {/* 연도 선택 칩 — 각 연도의 가장 최근 달로 이동. 좁은 화면에서도 한 줄에 다 보이도록 균등 분할 */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))`, gap: 6, marginBottom: 8 }}>
            {years.map(year => {
              const active = year === selectedYear
              const target = monthsByYear.get(year)?.[0] ?? selectedMonth
              return (
                <Link
                  key={year}
                  href={`/houses/${id}/stay?month=${target}`}
                  scroll={false}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    padding: '7px 6px',
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: active ? 600 : 400,
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    textDecoration: 'none',
                    background: active ? '#1d4ed8' : '#111118',
                    border: `0.5px solid ${active ? '#3b82f6' : '#1e1e28'}`,
                    color: active ? '#fff' : '#888',
                  }}
                >
                  {year}년
                </Link>
              )
            })}
          </div>

          {/* 월 선택 칩 — 선택한 연도의 12개월만, 최신 달부터 가로 스크롤 */}
          <div style={{ margin: '0 -16px 12px', padding: '0 16px 4px', display: 'flex', gap: 6, overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
            {selectedYearMonths.map(month => {
              const active = month === selectedMonth
              return (
                <Link
                  key={month}
                  href={`/houses/${id}/stay?month=${month}`}
                  scroll={false}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    flexShrink: 0,
                    padding: '7px 12px',
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: active ? 600 : 400,
                    whiteSpace: 'nowrap',
                    textDecoration: 'none',
                    background: active ? '#1d4ed8' : '#111118',
                    border: `0.5px solid ${active ? '#3b82f6' : '#1e1e28'}`,
                    color: active ? '#fff' : '#888',
                  }}
                >
                  {monthLong(month)}
                </Link>
              )
            })}
          </div>

          {selectedMonth !== thisMonth && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <Link
                href={`/houses/${id}/stay?month=${thisMonth}`}
                scroll={false}
                style={{ flexShrink: 0, fontSize: 12, color: '#60a5fa', textDecoration: 'none', background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 8, padding: '4px 10px' }}
              >
                최신 달 →
              </Link>
            </div>
          )}

          {/* 요약 */}
          <div style={{ background: 'linear-gradient(135deg, #0d1a2e 0%, #111828 100%)', border: '0.5px solid #1e3a5f', borderRadius: 20, padding: 20, marginBottom: 16 }}>
            <p style={{ fontSize: 13, color: '#60a5fa', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 10 }}>
              {monthLong(selectedMonth)} 매출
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
                <p style={{ fontSize: 17, color: '#888' }}>{selectedMonth === thisMonth ? '이번 달 기록이 없어요' : '이 달 기록이 없어요'}</p>
                <span style={{ fontSize: 14, color: '#60a5fa' }}>아래에서 입력 →</span>
              </div>
            )}
          </div>

          {/* 웹 방문자 — 연결된 아임웹 사이트가 있는 숙소만, 선택한 달 기준 */}
          {webSite && (
            <HouseWebVisitorsCard
              siteName={webSite.name}
              month={selectedMonth}
              point={webPoint}
              prev={webPrev}
              trend={webTrend}
              ready={webReady}
            />
          )}

          {/* 선택 기간(6·12개월) 요약 카드 + 차트 — 같은 기간 상태를 공유한다 */}
          {metrics.length > 0 ? (
            <StayWindowPanel data={metrics} thisMonth={thisMonth} defaultWindow={12} focusMonth={selectedMonth} />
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
