import { auth } from '@/auth'
import { prisma } from '@/lib/db'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import BackHomeButtons from '@/app/components/BackHomeButtons'
import HouseWebVisitorsCard from '@/app/components/HouseWebVisitorsCard'
import { isValidMonth, monthLong, monthSeries, shiftMonth, thisMonthString } from '@/lib/stay'
import {
  summarizeWebSiteMonths,
  webSiteForHouse,
  WEB_METRICS_START_MONTH,
  type WebMetricLike,
  type WebSiteMonthPoint,
} from '@/lib/web'

export const dynamic = 'force-dynamic'

/** 집계 시작(2026-01)부터 이번 달까지, 최신 달이 앞 */
function getWebMonthOptions() {
  const months: string[] = []
  let month = thisMonthString()
  while (month >= WEB_METRICS_START_MONTH && months.length < 120) {
    months.push(month)
    month = shiftMonth(month, -1)
  }
  return months
}

export default async function HouseWebPage({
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
    select: { id: true, address: true, addressDetail: true, userId: true },
  })
  if (!house) notFound()

  if (house.userId !== userId) {
    const access = await prisma.houseAccess.findUnique({
      where: { houseId_userId: { houseId: id, userId } },
      select: { id: true },
    })
    if (!access) notFound()
  }

  const webSite = webSiteForHouse(house.address, house.addressDetail)

  const header = (
    <div style={{ marginBottom: 24 }}>
      <BackHomeButtons houseId={id} />
      <p style={{ fontSize: 13, color: '#555', marginTop: 14 }}>{house.address}{house.addressDetail ? `, ${house.addressDetail}` : ''}</p>
      <h1 style={{ fontSize: 22, fontWeight: 500, marginTop: 4 }}>웹 방문자</h1>
      <p style={{ fontSize: 14, color: '#555', marginTop: 6 }}>
        숙소 아임웹 사이트의 월별 방문자와 페이지뷰예요
      </p>
    </div>
  )

  // 연결된 아임웹 사이트가 없는 숙소(노모어·모여집 등) — 주소로 직접 들어와도 안내만 보여 주고 깨지지 않게
  if (!webSite) {
    return (
      <div style={{ padding: '20px 16px 40px', width: '100%', boxSizing: 'border-box' }}>
        {header}
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 24, textAlign: 'center', color: '#555' }}>
          <i className="ti ti-world-off" style={{ fontSize: 30, display: 'block', marginBottom: 10 }} />
          <p style={{ fontSize: 15, color: '#888', marginBottom: 6 }}>이 숙소에는 연결된 아임웹 사이트가 없어요</p>
          <p style={{ fontSize: 13, color: '#444', lineHeight: 1.7 }}>
            아임웹 사이트가 연결된 숙소(제로플레이스·수화림·조천마실·눈먼고래)만<br />
            웹 방문자 기록을 볼 수 있어요
          </p>
        </div>
        <Link
          href={`/houses/${id}`}
          style={{ display: 'block', textAlign: 'center', marginTop: 20, fontSize: 15, color: '#60a5fa', textDecoration: 'none' }}
        >
          숙소 홈으로 돌아가기 →
        </Link>
      </div>
    )
  }

  const thisMonth = thisMonthString()
  const monthOptions = getWebMonthOptions()
  const selectedMonth = isValidMonth(rawMonth) && monthOptions.includes(rawMonth) ? rawMonth : thisMonth

  // 연도별 묶음 — monthOptions가 최신순이라 연도 키도 최신순(2026…)으로 만들어진다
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
  // 연도 목록 — 선택한 달까지의 달만(이번 해의 아직 오지 않은 달은 감춘다)
  const yearMonthsToDate = selectedYearMonths.filter(m => m <= selectedMonth)

  const prevMonth = shiftMonth(selectedMonth, -1)
  const trendMonths = monthSeries(selectedMonth, 6)
  // 선택한 달의 추이(6개월)와 선택한 해 전체를 한 번에 읽는다
  const queryStart = trendMonths[0] < `${selectedYear}-01` ? trendMonths[0] : `${selectedYear}-01`

  let webPoint: WebSiteMonthPoint | null = null
  let webPrev: WebSiteMonthPoint | null = null
  let webTrend: WebSiteMonthPoint[] = []
  let byMonth = new Map<string, WebSiteMonthPoint>()
  let webReady = true
  try {
    const webRows = await prisma.webMetric.findMany({
      where: {
        siteKey: webSite.key,
        date: { gte: `${queryStart}-01`, lte: `${selectedMonth}-31` },
      },
      select: { siteKey: true, date: true, visitors: true, pageViews: true },
    })
    byMonth = summarizeWebSiteMonths(webSite.key, webRows as WebMetricLike[])
    webPoint = byMonth.get(selectedMonth) ?? null
    webPrev = byMonth.get(prevMonth) ?? null
    webTrend = trendMonths.map(m => byMonth.get(m) ?? { month: m, visitors: 0, pageViews: 0, days: 0, lastDay: null })
  } catch {
    // WebMetric 테이블이 아직 없거나 조회에 실패해도 화면은 그대로 보여 준다
    webReady = false
  }

  const yearPoints = yearMonthsToDate.map(m => byMonth.get(m) ?? null)
  const yearVisitors = yearPoints.reduce((sum, p) => sum + (p?.visitors ?? 0), 0)
  const yearPageViews = yearPoints.reduce((sum, p) => sum + (p?.pageViews ?? 0), 0)
  const yearDaysWithData = yearPoints.filter(Boolean).length

  return (
    <div style={{ padding: '20px 16px 40px', width: '100%', boxSizing: 'border-box' }}>
      {header}

      {/* 연도 선택 칩 — 연도가 둘 이상일 때만 */}
      {years.length > 1 && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))`, gap: 6, marginBottom: 8 }}>
          {years.map(year => {
            const active = year === selectedYear
            const target = monthsByYear.get(year)?.[0] ?? selectedMonth
            return (
              <Link
                key={year}
                href={`/houses/${id}/web?month=${target}`}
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
      )}

      {/* 월 선택 칩 — 선택한 연도의 집계된 달만, 최신 달부터 가로 스크롤 */}
      <div style={{ margin: '0 -16px 12px', padding: '0 16px 4px', display: 'flex', gap: 6, overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
        {yearMonthsToDate.map(month => {
          const active = month === selectedMonth
          return (
            <Link
              key={month}
              href={`/houses/${id}/web?month=${month}`}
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
            href={`/houses/${id}/web?month=${thisMonth}`}
            scroll={false}
            style={{ flexShrink: 0, fontSize: 12, color: '#60a5fa', textDecoration: 'none', background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 8, padding: '4px 10px' }}
          >
            이번 달 →
          </Link>
        </div>
      )}

      {/* 선택한 달 방문자·페이지뷰 — 기간 배지·전월 대비·최근 6개월 추이 */}
      <HouseWebVisitorsCard
        siteName={webSite.name}
        month={selectedMonth}
        point={webPoint}
        prev={webPrev}
        trend={webTrend}
        ready={webReady}
      />

      {/* 선택한 해 월별 목록 */}
      <section style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
          <p style={{ fontSize: 13, color: '#444', textTransform: 'uppercase', letterSpacing: 1 }}>{selectedYear}년 월별</p>
          <p style={{ fontSize: 12, color: '#444' }}>
            {yearDaysWithData}개월 기록 · 방문자 {yearVisitors.toLocaleString('ko-KR')}명
          </p>
        </div>
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: '4px 14px' }}>
          {yearMonthsToDate.map(month => {
            const p = byMonth.get(month) ?? null
            const active = month === selectedMonth
            return (
              <Link
                key={month}
                href={`/houses/${id}/web?month=${month}`}
                scroll={false}
                style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                  padding: '11px 0', textDecoration: 'none',
                  borderBottom: '0.5px solid #1a1a24',
                }}
              >
                <span style={{ fontSize: 14, color: active ? '#60a5fa' : '#888', fontWeight: active ? 600 : 400 }}>{monthLong(month)}</span>
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexShrink: 0 }}>
                  {p ? (
                    <>
                      <span style={{ fontSize: 15, color: active ? '#fff' : '#ccc', fontWeight: 500 }}>{p.visitors.toLocaleString('ko-KR')}명</span>
                      <span style={{ fontSize: 12, color: '#555', minWidth: 56, textAlign: 'right' }}>PV {p.pageViews.toLocaleString('ko-KR')}</span>
                    </>
                  ) : (
                    <span style={{ fontSize: 13, color: '#333' }}>{webReady ? '기록 없음' : '—'}</span>
                  )}
                </span>
              </Link>
            )
          })}
        </div>
        <p style={{ fontSize: 11, color: '#3a3a44', marginTop: 8 }}>
          {selectedYear}년 누적 페이지뷰 {yearPageViews.toLocaleString('ko-KR')} · 아임웹 {webSite.name} 기간별 분석 일별 합계
        </p>
      </section>

      <Link href="/analytics" style={{ display: 'block', textAlign: 'center', marginTop: 28, fontSize: 15, color: '#60a5fa', textDecoration: 'none' }}>
        분석 화면에서 다른 숙소와 함께 보기 →
      </Link>
    </div>
  )
}
