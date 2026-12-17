import { monthLong } from '@/lib/stay'
import { WEB_METRICS_START_MONTH, type WebSiteMonthPoint } from '@/lib/web'

function daysInMonth(month: string) {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
}

/**
 * 숙소 한 곳의 웹 방문자(아임웹) 카드 — /analytics의 WebVisitorsSection과 같은 다크 카드 톤.
 * point가 null이면(자료 없음·조회 실패) 이유를 담은 작은 카드만 보여 준다.
 * 연결된 아임웹 사이트가 없는 숙소는 이 컴포넌트를 아예 그리지 않는다(호출부에서 판단).
 */
export default function HouseWebVisitorsCard({
  siteName,
  month,
  point,
  prev,
  trend,
  ready,
}: {
  siteName: string
  month: string
  point: WebSiteMonthPoint | null
  prev: WebSiteMonthPoint | null
  trend: WebSiteMonthPoint[]
  ready: boolean
}) {
  const monthNum = Number(month.slice(5))

  if (!point) {
    const message = !ready
      ? '웹 방문자 기록을 아직 불러올 수 없어요'
      : month < WEB_METRICS_START_MONTH
        ? '선택한 달의 웹 방문자 기록이 없어요 (2026년 1월부터 집계)'
        : '선택한 달의 웹 방문자 기록이 없어요'
    return (
      <section style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
          <p style={{ fontSize: 13, color: '#444', textTransform: 'uppercase', letterSpacing: 1 }}>웹 방문자</p>
          <p style={{ fontSize: 12, color: '#444' }}>아임웹 · {siteName}</p>
        </div>
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: '16px 14px' }}>
          <p style={{ fontSize: 13, color: '#555' }}>{message}</p>
        </div>
      </section>
    )
  }

  const partial = point.lastDay != null && point.lastDay < daysInMonth(month)
  const rangeLabel = partial ? `${monthNum}월 ${point.lastDay}일까지 집계` : '월 전체 집계'
  const diff = prev ? point.visitors - prev.visitors : null
  const maxVisitors = Math.max(...trend.map(t => t.visitors), 1)

  return (
    <section style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
        <p style={{ fontSize: 13, color: '#444', textTransform: 'uppercase', letterSpacing: 1 }}>웹 방문자</p>
        <p style={{ fontSize: 12, color: '#444' }}>아임웹 · {siteName}</p>
      </div>

      <div style={{ background: 'linear-gradient(135deg, #0d1a2e 0%, #111828 100%)', border: '0.5px solid #1e3a5f', borderRadius: 20, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <p style={{ fontSize: 13, color: '#60a5fa', letterSpacing: 1 }}>{monthLong(month)} 웹 방문자</p>
          {partial && (
            <span style={{ fontSize: 11, color: '#60a5fa', background: '#111828', border: '0.5px solid #1e3a5f', borderRadius: 999, padding: '3px 8px', flexShrink: 0 }}>
              {monthNum}월 {point.lastDay}일까지
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 30, fontWeight: 700, color: '#fff', letterSpacing: -1 }}>{point.visitors.toLocaleString('ko-KR')}</span>
          <span style={{ fontSize: 14, color: '#888' }}>명 방문</span>
          <span style={{ fontSize: 14, color: '#555' }}>·</span>
          <span style={{ fontSize: 15, color: '#60a5fa', fontWeight: 500 }}>페이지뷰 {point.pageViews.toLocaleString('ko-KR')}</span>
        </div>

        <p style={{ fontSize: 13, marginTop: 8, color: diff == null ? '#555' : diff > 0 ? '#34d399' : diff < 0 ? '#f87171' : '#888' }}>
          {diff == null
            ? '전월 기록이 없어 비교할 수 없어요'
            : diff === 0
              ? '전월과 같은 방문자 수예요'
              : `전월 대비 ${diff > 0 ? '▲ +' : '▼ '}${Math.abs(diff).toLocaleString('ko-KR')}명`}
        </p>

        {trend.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '0.5px solid #1e3a5f' }}>
            <p style={{ fontSize: 12, color: '#555', marginBottom: 8 }}>최근 {trend.length}개월 방문자</p>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
              {trend.map(t => {
                const active = t.month === month
                const hasData = t.days > 0
                const barHeight = hasData ? Math.max(Math.round((t.visitors / maxVisitors) * 44), 3) : 2
                return (
                  <div key={t.month} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 10, color: active ? '#fff' : hasData ? '#888' : '#333' }}>
                      {hasData ? t.visitors.toLocaleString('ko-KR') : '—'}
                    </span>
                    <div style={{ width: '100%', height: 44, display: 'flex', alignItems: 'flex-end' }}>
                      <div style={{ width: '100%', height: barHeight, borderRadius: 3, background: active ? '#3b82f6' : hasData ? '#1e3a5f' : '#16161f' }} />
                    </div>
                    <span style={{ fontSize: 10, color: active ? '#60a5fa' : '#555', whiteSpace: 'nowrap' }}>
                      {Number(t.month.slice(5))}월
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <p style={{ fontSize: 11, color: '#444', marginTop: 10 }}>{rangeLabel} · 아임웹 기간별 분석 일별 합계</p>
      </div>
    </section>
  )
}
