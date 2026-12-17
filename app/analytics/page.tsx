import { prisma } from '@/lib/db'
import Link from 'next/link'
import UtilityChart from '@/app/components/UtilityChart'
import StayChart from '@/app/components/StayChart'
import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { averageOccupancy, formatKRWFull, isValidMonth, monthLong, shiftMonth, thisMonthString, type StayMetricLike } from '@/lib/stay'
import { summarizeWebMonth, WEB_METRICS_START_MONTH, type WebMonthSummary } from '@/lib/web'

export const revalidate = 60

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) redirect('/login')

  const sp = await searchParams
  const rawMonth = Array.isArray(sp.month) ? sp.month[0] : sp.month

  const houseInclude = {
    utilities: { orderBy: { month: 'desc' as const }, take: 7 },
    valuation: true,
    _count: { select: { histories: true, inventories: true } },
    // 5년치(60개월) 기록과 선택한 과거 달의 6/12개월 창까지 거슬러 볼 수 있게 넉넉히 읽는다
    stayMetrics: { orderBy: { month: 'desc' as const }, take: 120 },
  }

  async function loadHousesWithStay() {
    const [owned, shared] = await Promise.all([
      prisma.house.findMany({ where: { userId }, include: houseInclude }),
      prisma.houseAccess.findMany({ where: { userId }, include: { house: { include: houseInclude } } }),
    ])
    return [...owned, ...shared.map(a => a.house)]
  }

  // StayMetric 테이블이 아직 없는 DB에서도 자산·공과금 분석은 그대로 보이도록
  let stayReady = true
  let houses: Awaited<ReturnType<typeof loadHousesWithStay>>
  try {
    houses = await loadHousesWithStay()
  } catch {
    stayReady = false
    const baseInclude = {
      utilities: { orderBy: { month: 'desc' as const }, take: 7 },
      valuation: true,
      _count: { select: { histories: true, inventories: true } },
    }
    const [owned, shared] = await Promise.all([
      prisma.house.findMany({ where: { userId }, include: baseInclude }),
      prisma.houseAccess.findMany({ where: { userId }, include: { house: { include: baseInclude } } }),
    ])
    houses = [...owned, ...shared.map(a => a.house)].map(h => ({ ...h, stayMetrics: [] as StayMetricLike[] })) as typeof houses
  }

  const fmt = (n: number) => n >= 100000000
    ? `${(n / 100000000).toFixed(1)}억`
    : n >= 10000
    ? `${Math.round(n / 10000).toLocaleString()}만원`
    : n.toLocaleString() + '원'

  function calcEstimated(house: typeof houses[0]) {
    const v = house.valuation
    if (!v) return null
    if (house.houseType === '아파트' && v.officialPrice) {
      return Math.round(v.officialPrice / (v.priceRatio ?? 0.70))
    }
    if (v.landPrice && v.landArea) {
      const landVal = Math.round(v.landPrice * v.landArea * (v.landShare ?? 1.0))
      const age = new Date().getFullYear() - (house.buildYear ?? new Date().getFullYear())
      const depr = Math.max(1 - (v.deprRate ?? 0.02) * age, 0.2)
      const buildVal = v.buildCostPerSqm && v.buildArea ? Math.round(v.buildCostPerSqm * v.buildArea * depr) : 0
      return landVal + buildVal
    }
    return null
  }

  const totalAssets = houses.reduce((sum, h) => sum + (calcEstimated(h) ?? 0), 0)

  const thisMonth = thisMonthString()

  // 기록이 있는 달을 최신순으로 모은다. 선택 달이 없거나 잘못되면 가장 최근 기록 달로, 기록이 없으면 이번 달로.
  const monthSet = new Set<string>()
  for (const h of houses) {
    for (const m of ((h.stayMetrics as StayMetricLike[] | undefined) ?? [])) monthSet.add(m.month)
  }
  const availableMonths = [...monthSet].sort((a, b) => b.localeCompare(a))
  const latestMonth = availableMonths[0] ?? thisMonth
  const selectedMonth = isValidMonth(rawMonth) && availableMonths.includes(rawMonth) ? rawMonth : latestMonth
  const monthOptions = availableMonths.length > 0 ? availableMonths : [thisMonth]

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

  // 웹 방문자(WebMetric) — 테이블이 없거나 조회에 실패해도 나머지 화면은 그대로 보이도록
  let webMonth: WebMonthSummary | null = null
  let webReady = true
  try {
    const webRows = await prisma.webMetric.findMany({
      where: { date: { startsWith: `${selectedMonth}-` } },
      select: { siteKey: true, date: true, visitors: true, pageViews: true },
    })
    webMonth = summarizeWebMonth(selectedMonth, webRows)
  } catch {
    webReady = false
  }

  return (
    <div style={{ padding: '24px 16px 0', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: 20 }}>
        <p style={{ fontSize: 13, color: '#555', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>분석</p>
        <h1 style={{ fontSize: 24, fontWeight: 500 }}>자산 분석</h1>
      </div>

      {/* 총 자산 카드 */}
      {totalAssets > 0 && (
        <div style={{ background: 'linear-gradient(135deg, #0d1a2e 0%, #111828 100%)', border: '0.5px solid #1e3a5f', borderRadius: 20, padding: 20, marginBottom: 24 }}>
          <p style={{ fontSize: 14, color: '#60a5fa', textTransform: 'uppercase', letterSpacing: 2, marginBottom: 10 }}>총 부동산 자산 추정</p>
          <p style={{ fontSize: 36, fontWeight: 700, color: '#fff', letterSpacing: -1, marginBottom: 4 }}>{fmt(totalAssets)}</p>
          <p style={{ fontSize: 14, color: '#555' }}>{houses.filter(h => calcEstimated(h) != null).length}개 주택 합산 · 참고용</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            {houses.map(h => {
              const est = calcEstimated(h)
              if (!est) return null
              return (
                <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 15, color: '#888', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: 8 }}>{h.address}</span>
                  <span style={{ fontSize: 16, fontWeight: 600, color: '#60a5fa', flexShrink: 0 }}>{fmt(est)}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <p style={{ fontSize: 15, color: '#666', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>스테이 매출 · 예약률</p>

      {houses.length === 0 ? null : (
        <div style={{ marginBottom: 8 }}>
          {/* 연도 선택 칩 — 각 연도의 가장 최근 기록 달로 이동. 좁은 화면에서도 5개가 다 보이도록 균등 분할 */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))`, gap: 6, marginBottom: 8 }}>
            {years.map(year => {
              const active = year === selectedYear
              const target = monthsByYear.get(year)?.[0] ?? selectedMonth
              return (
                <Link
                  key={year}
                  href={`/analytics?month=${target}`}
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

          {/* 월 선택 칩 — 선택한 연도의 12개월만 */}
          <div style={{ margin: '0 -16px 12px', padding: '0 16px 4px', display: 'flex', gap: 6, overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
            {selectedYearMonths.map(month => {
              const active = month === selectedMonth
              return (
                <Link
                  key={month}
                  href={`/analytics?month=${month}`}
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

          {selectedMonth !== latestMonth && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: 12, color: '#555' }}>{monthLong(latestMonth)}이 최신 기록이에요</span>
              <Link
                href={`/analytics?month=${latestMonth}`}
                scroll={false}
                style={{ flexShrink: 0, fontSize: 12, color: '#60a5fa', textDecoration: 'none', background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 8, padding: '4px 10px' }}
              >
                최신 달 →
              </Link>
            </div>
          )}

          {(() => {
            const withStay = houses.filter(h => ((h.stayMetrics as StayMetricLike[] | undefined)?.length ?? 0) > 0)
            const monthTotals = withStay
              .map(h => ((h.stayMetrics as StayMetricLike[]) ?? []).find(m => m.month === selectedMonth))
              .filter(Boolean) as StayMetricLike[]
            if (withStay.length > 1 && monthTotals.length > 0) {
              const total = monthTotals.reduce((sum, m) => sum + m.revenue, 0)
              return (
                <div style={{ background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 14, padding: 16, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 13, color: '#60a5fa', marginBottom: 4 }}>{monthLong(selectedMonth)} 전체 매출</p>
                    <p style={{ fontSize: 22, fontWeight: 600, color: '#fff' }}>{formatKRWFull(total)}</p>
                  </div>
                  <p style={{ fontSize: 13, color: '#555', textAlign: 'right', flexShrink: 0 }}>{monthTotals.length}개 집 기록</p>
                </div>
              )
            }
            return null
          })()}
        </div>
      )}

      {/* 웹 방문자 — 월 선택·전체 매출 바로 아래, 개별 집 카드 위 */}
      <WebVisitorsSection month={selectedMonth} summary={webMonth} ready={webReady} />

      {houses.length === 0 ? null : (
        <div>
          {houses.map(house => (
            <StayHouseCard key={house.id} house={house} selectedMonth={selectedMonth} stayReady={stayReady} />
          ))}
        </div>
      )}

      <p style={{ fontSize: 15, color: '#666', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 16 }}>공과금 분석</p>

      {houses.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#555' }}>
          <i className="ti ti-chart-bar" style={{ fontSize: 42, display: 'block', marginBottom: 8 }} />
          <p>등록된 주택이 없습니다</p>
        </div>
      ) : (
        houses.map(house => {
          const thisUtil = house.utilities.find(u => u.month === thisMonth)
          const prevMonth = (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) })()
          const prevUtil = house.utilities.find(u => u.month === prevMonth)
          const sorted = [...house.utilities].sort((a, b) => a.month.localeCompare(b.month)).slice(-6)
          const totals = sorted.map(u => (u.electric || 0) + (u.water || 0) + (u.gas || 0) + (u.telecom || 0))
          const maxTotal = Math.max(...totals, 1)
          const thisTotal = thisUtil ? (thisUtil.electric || 0) + (thisUtil.water || 0) + (thisUtil.gas || 0) + (thisUtil.telecom || 0) : null
          const prevTotal = prevUtil ? (prevUtil.electric || 0) + (prevUtil.water || 0) + (prevUtil.gas || 0) + (prevUtil.telecom || 0) : null
          const diff = thisTotal != null && prevTotal != null ? thisTotal - prevTotal : null

          return (
            <div key={house.id} style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <p style={{ fontSize: 17, fontWeight: 500 }}>{house.address}</p>
                  <p style={{ fontSize: 13, color: '#555' }}>{house.houseType}</p>
                </div>
                <Link href={`/houses/${house.id}?tab=utility`} style={{ fontSize: 14, color: '#60a5fa', textDecoration: 'none', background: '#0d1a2e', padding: '6px 12px', borderRadius: 8, border: '0.5px solid #1e3a5f' }}>
                  입력하기
                </Link>
              </div>

              {/* 이번달 vs 전달 */}
              {thisTotal != null && (
                <div style={{ background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 14, padding: 16, marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <div>
                      <p style={{ fontSize: 13, color: '#60a5fa', marginBottom: 4 }}>이번달 합계</p>
                      <p style={{ fontSize: 26, fontWeight: 600, color: '#fff' }}>{thisTotal.toLocaleString()}원</p>
                    </div>
                    {diff != null && (
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ fontSize: 13, color: '#555', marginBottom: 4 }}>전월 대비</p>
                        <p style={{ fontSize: 18, fontWeight: 500, color: diff > 0 ? '#f87171' : '#34d399' }}>
                          {diff > 0 ? '▲ +' : '▼ '}{diff.toLocaleString()}원
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 항목별 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
                    {[
                      { label: '전기세', icon: 'ti-bolt', color: '#fbbf24', val: thisUtil?.electric, prev: prevUtil?.electric },
                      { label: '수도세', icon: 'ti-droplet', color: '#60a5fa', val: thisUtil?.water, prev: prevUtil?.water },
                      { label: '가스비', icon: 'ti-flame', color: '#f97316', val: thisUtil?.gas, prev: prevUtil?.gas },
                      { label: '통신비', icon: 'ti-wifi', color: '#34d399', val: thisUtil?.telecom, prev: prevUtil?.telecom },
                    ].map(({ label, icon, color, val, prev }) => {
                      const d = val != null && prev != null ? val - prev : null
                      return (
                        <div key={label} style={{ background: '#111828', borderRadius: 10, padding: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <i className={`ti ${icon}`} style={{ fontSize: 16, color }} />
                            {d != null && <span style={{ fontSize: 11, color: d > 0 ? '#f87171' : '#34d399' }}>{d > 0 ? '▲' : '▼'}{Math.abs(d / 1000).toFixed(0)}K</span>}
                          </div>
                          <p style={{ fontSize: 12, color: '#555', marginBottom: 2 }}>{label}</p>
                          <p style={{ fontSize: 15, fontWeight: 500 }}>{val != null ? val.toLocaleString() + '원' : '—'}</p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 바 + 선형 차트 */}
              {sorted.length > 0 && (
                <UtilityChart data={house.utilities} thisMonth={thisMonth} />
              )}

              {house.utilities.length === 0 && (
                <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 24, textAlign: 'center', color: '#555' }}>
                  <i className="ti ti-bolt" style={{ fontSize: 30, display: 'block', marginBottom: 6 }} />
                  <p style={{ fontSize: 15 }}>공과금 데이터가 없어요</p>
                </div>
              )}

              <div style={{ height: 1, background: '#1e1e28', marginTop: 8 }} />
            </div>
          )
        })
      )}
    </div>
  )
}

/** 선택한 달의 웹 방문자(아임웹 5개 사이트) 섹션 */
function WebVisitorsSection({ month, summary, ready }: { month: string; summary: WebMonthSummary | null; ready: boolean }) {
  const monthNum = Number(month.slice(5))

  if (!summary) {
    const message = !ready
      ? '웹 방문자 기록을 아직 불러올 수 없어요'
      : month >= WEB_METRICS_START_MONTH
        ? '이 달의 웹 방문자 기록이 없어요'
        : '이 달의 웹 방문자 기록은 2026년 1월부터 있어요'
    return (
      <section style={{ margin: '16px 0 28px' }}>
        <p style={{ fontSize: 15, color: '#666', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>웹 방문자</p>
        <p style={{ fontSize: 12, color: '#555', marginBottom: 12 }}>아임웹 기간별 분석 · 사이트별 일별 합계</p>
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: '16px 14px' }}>
          <p style={{ fontSize: 13, color: '#555' }}>{message}</p>
        </div>
      </section>
    )
  }

  const daysInMonth = new Date(Number(month.slice(0, 4)), monthNum, 0).getDate()
  const partial = summary.lastDay != null && summary.lastDay < daysInMonth
  const rangeLabel = partial ? `${monthNum}/1~${summary.lastDay} 집계` : '월 전체 집계'

  return (
    <section style={{ margin: '16px 0 28px' }}>
      <p style={{ fontSize: 15, color: '#666', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>웹 방문자</p>
      <p style={{ fontSize: 12, color: '#555', marginBottom: 12 }}>아임웹 기간별 분석 · 사이트별 일별 합계</p>

      {/* 선택 달 전체 합계 */}
      <div style={{ background: 'linear-gradient(135deg, #0d1a2e 0%, #111828 100%)', border: '0.5px solid #1e3a5f', borderRadius: 20, padding: 18, marginBottom: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <p style={{ fontSize: 13, color: '#60a5fa', letterSpacing: 1 }}>{monthLong(month)} 웹 방문자</p>
          {partial && (
            <span style={{ fontSize: 11, color: '#60a5fa', background: '#111828', border: '0.5px solid #1e3a5f', borderRadius: 999, padding: '3px 8px', flexShrink: 0 }}>
              {monthNum}월 {summary.lastDay}일까지
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 34, fontWeight: 700, color: '#fff', letterSpacing: -1 }}>{summary.visitors.toLocaleString('ko-KR')}</span>
          <span style={{ fontSize: 14, color: '#888' }}>명 방문</span>
          <span style={{ fontSize: 14, color: '#555' }}>·</span>
          <span style={{ fontSize: 15, color: '#60a5fa', fontWeight: 500 }}>페이지뷰 {summary.pageViews.toLocaleString('ko-KR')}</span>
        </div>
        <p style={{ fontSize: 12, color: '#555', marginTop: 8 }}>
          5개 사이트 단순 합산(사이트 간 중복 방문자 제외 안 함) · {rangeLabel}
        </p>
      </div>

      {/* 사이트별 카드 — 모바일 2열 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {summary.sites.map(site => {
          const isBrand = site.tag === '브랜드'
          return (
            <div key={site.key} style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <p style={{ fontSize: 13, color: '#aaa', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{site.name}</p>
                <span style={{ fontSize: 10, color: isBrand ? '#fbbf24' : '#60a5fa', background: isBrand ? '#1a1608' : '#0d1a2e', border: `0.5px solid ${isBrand ? '#3d3316' : '#1e3a5f'}`, borderRadius: 999, padding: '2px 6px', flexShrink: 0 }}>
                  {site.tag}
                </span>
              </div>
              {site.days > 0 ? (
                <>
                  <p style={{ fontSize: 22, fontWeight: 600, color: '#fff', letterSpacing: -0.5 }}>
                    {site.visitors.toLocaleString('ko-KR')}
                    <span style={{ fontSize: 12, color: '#888', fontWeight: 400, marginLeft: 3 }}>명</span>
                  </p>
                  <p style={{ fontSize: 12, color: '#60a5fa', marginTop: 4 }}>페이지뷰 {site.pageViews.toLocaleString('ko-KR')}</p>
                </>
              ) : (
                <p style={{ fontSize: 14, color: '#444' }}>기록 없음</p>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 집 한 채의 스테이 매출·예약률 카드 */
function StayHouseCard({ house, selectedMonth, stayReady }: { house: any; selectedMonth: string; stayReady: boolean }) {
  const metrics: StayMetricLike[] = [...((house.stayMetrics as StayMetricLike[] | undefined) ?? [])]
    .sort((a, b) => a.month.localeCompare(b.month))

  const manageLink = (
    <Link href={`/houses/${house.id}/stay?month=${selectedMonth}`} style={{ fontSize: 14, color: '#60a5fa', textDecoration: 'none', background: '#0d1a2e', padding: '6px 12px', borderRadius: 8, border: '0.5px solid #1e3a5f', flexShrink: 0 }}>
      {metrics.length > 0 ? '관리' : '입력하기'}
    </Link>
  )

  if (metrics.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: '14px 16px', marginBottom: 8 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 15, color: '#aaa', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{house.address}</p>
          <p style={{ fontSize: 13, color: '#555', marginTop: 3 }}>
            {stayReady ? '스테이 매출 기록이 없어요' : '스테이 기록을 아직 불러올 수 없어요'}
          </p>
        </div>
        {manageLink}
      </div>
    )
  }

  const thisMonthRow = metrics.find(m => m.month === selectedMonth)
  const prevMonthRow = metrics.find(m => m.month === shiftMonth(selectedMonth, -1))
  const diff = thisMonthRow && prevMonthRow ? thisMonthRow.revenue - prevMonthRow.revenue : null
  // 선택 달을 끝으로 하는 창(미래 달 제외)
  const last6 = metrics.filter(m => m.month >= shiftMonth(selectedMonth, -5) && m.month <= selectedMonth)
  const last12 = metrics.filter(m => m.month >= shiftMonth(selectedMonth, -11) && m.month <= selectedMonth)
  const revenue6 = last6.reduce((sum, m) => sum + m.revenue, 0)
  const revenue12 = last12.reduce((sum, m) => sum + m.revenue, 0)
  const avgOcc = averageOccupancy(last6)

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 17, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{house.address}</p>
          <p style={{ fontSize: 13, color: '#555', marginTop: 2 }}>{house.houseType} · 스테이</p>
        </div>
        {manageLink}
      </div>

      {/* 선택 달 vs 전월 */}
      <div style={{ background: '#0d1a2e', border: '0.5px solid #1e3a5f', borderRadius: 14, padding: 16, marginBottom: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 13, color: '#60a5fa', marginBottom: 4 }}>{monthLong(selectedMonth)} 매출</p>
            <p style={{ fontSize: thisMonthRow ? 26 : 17, fontWeight: thisMonthRow ? 600 : 400, color: thisMonthRow ? '#fff' : '#777' }}>
              {thisMonthRow ? formatKRWFull(thisMonthRow.revenue) : '기록 없음'}
            </p>
          </div>
          <div style={{ textAlign: 'right' }}>
            {diff != null ? (
              <>
                <p style={{ fontSize: 13, color: '#555', marginBottom: 4 }}>전월 대비</p>
                <p style={{ fontSize: 17, fontWeight: 500, color: diff >= 0 ? '#34d399' : '#f87171' }}>
                  {diff >= 0 ? '▲ +' : '▼ '}{formatKRWFull(Math.abs(diff))}
                </p>
              </>
            ) : thisMonthRow?.occupancyRate != null ? (
              <>
                <p style={{ fontSize: 13, color: '#555', marginBottom: 4 }}>예약률</p>
                <p style={{ fontSize: 17, fontWeight: 500, color: '#60a5fa' }}>{Math.round(thisMonthRow.occupancyRate)}%</p>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* 누적 · 평균 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
        <div style={{ background: '#111118', borderRadius: 12, padding: 12 }}>
          <p style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>6개월 누적</p>
          <p style={{ fontSize: 15, fontWeight: 600, color: '#fbbf24' }}>{revenue6 > 0 ? formatKRWFull(revenue6) : '—'}</p>
        </div>
        <div style={{ background: '#111118', borderRadius: 12, padding: 12 }}>
          <p style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>12개월 누적</p>
          <p style={{ fontSize: 15, fontWeight: 600, color: '#fbbf24' }}>{revenue12 > 0 ? formatKRWFull(revenue12) : '—'}</p>
        </div>
        <div style={{ background: '#111118', borderRadius: 12, padding: 12 }}>
          <p style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>평균 예약률</p>
          <p style={{ fontSize: 15, fontWeight: 600, color: avgOcc != null ? '#60a5fa' : '#333' }}>
            {avgOcc != null ? `${Math.round(avgOcc)}%` : '—'}
          </p>
        </div>
      </div>

      <StayChart data={metrics} focusMonth={selectedMonth} />
      <div style={{ height: 1, background: '#1e1e28', marginTop: 8 }} />
    </div>
  )
}
