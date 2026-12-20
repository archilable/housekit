// 스테이 매출·예약률 관련 공용 계산/포맷 헬퍼

export interface StayMetricLike {
  month: string            // "2026-12"
  revenue: number          // 원
  occupancyRate?: number | null
  nightsBooked?: number | null
  notes?: string | null
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && MONTH_RE.test(value)
}

/** "2026-12" + delta(월) → "2026-11" */
export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** endMonth를 포함해 과거로 count개월 */
export function monthSeries(endMonth: string, count: number) {
  return Array.from({ length: count }, (_, i) => shiftMonth(endMonth, -(count - 1 - i)))
}

/** 4,250,000 → "425만" / 125,000,000 → "1.3억" (차트 레이블용 압축 표기) */
export function formatKRW(n: number) {
  if (!Number.isFinite(n)) return '-'
  const abs = Math.abs(n)
  if (abs >= 100000000) {
    const v = n / 100000000
    return `${v >= 10 ? Math.round(v) : v.toFixed(1)}억`
  }
  if (abs >= 10000) return `${Math.round(n / 10000).toLocaleString('ko-KR')}만`
  return n.toLocaleString('ko-KR')
}

/** 4250000 → "4,250,000원" */
export function formatKRWFull(n: number) {
  return `${Math.round(n).toLocaleString('ko-KR')}원`
}

/** "2026-12" → "26.12" (차트 축 레이블) */
export function monthShort(month: string) {
  return `${month.slice(2, 4)}.${month.slice(5)}`
}

/** "2026-12" → "2026년 12월" */
export function monthLong(month: string) {
  return `${month.slice(0, 4)}년 ${month.slice(5)}월`
}

/**
 * DB의 updatedAt(UTC)을 한국 시간(KST = UTC+9) 날짜로 바꿔 "12.19 기준" 형태로 보여 준다.
 * 서버 타임존(Vercel은 UTC)과 상관없이 UTC+9로 고정 계산한다.
 * month("2026-12")를 주면 같은 해일 때는 연도를 줄여 "12.19 기준",
 * 다른 해일 때는 "2026.12.17 기준"처럼 연도를 붙인다.
 */
export function formatUpdatedDateKst(updatedAt: Date | string | null | undefined, month?: string): string | null {
  if (!updatedAt) return null
  const d = updatedAt instanceof Date ? updatedAt : new Date(updatedAt)
  if (Number.isNaN(d.getTime())) return null
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000)
  const year = kst.getUTCFullYear()
  const monthNum = kst.getUTCMonth() + 1
  const day = kst.getUTCDate()
  const sameYear = !!month && Number(month.slice(0, 4)) === year
  return `${sameYear ? '' : `${year}.`}${monthNum}.${day} 기준`
}

export function averageOccupancy(data: StayMetricLike[]) {
  const rates = data.map(d => d.occupancyRate).filter((r): r is number => r != null)
  if (rates.length === 0) return null
  return rates.reduce((a, b) => a + b, 0) / rates.length
}

export interface StayWindowPoint {
  month: string
  metric: StayMetricLike | null
  revenue: number
  rate: number | null
}

/**
 * 최근 windowMonths개월(기본 이번 달 기준)의 월별 시리즈와 누적 매출·평균 예약률을 계산한다.
 * 창의 끝: focusMonth가 있으면 그 달, 없으면 이번 달.
 * 단, 데이터가 창보다 모두 과거면 마지막 데이터 달까지 보여준다.
 * 평균 예약률은 값이 있는 달만으로 평균 낸다.
 */
export function stayWindow(
  data: StayMetricLike[],
  opts: { currentMonth: string; windowMonths: number; focusMonth?: string },
) {
  const { currentMonth, windowMonths, focusMonth } = opts
  const sorted = [...data].sort((a, b) => a.month.localeCompare(b.month))
  const latest = sorted[sorted.length - 1]?.month
  const windowStart = shiftMonth(currentMonth, -(windowMonths - 1))
  const endMonth = focusMonth
    ? focusMonth
    : latest && latest > currentMonth ? latest : latest && latest < windowStart ? latest : currentMonth
  const byMonth = new Map(sorted.map(d => [d.month, d]))
  const series: StayWindowPoint[] = monthSeries(endMonth, windowMonths).map(month => {
    const metric = byMonth.get(month) ?? null
    return { month, metric, revenue: metric?.revenue ?? 0, rate: metric?.occupancyRate ?? null }
  })
  const cumulative = series.reduce((sum, s) => sum + s.revenue, 0)
  const avgOcc = averageOccupancy(series.filter(s => s.metric).map(s => s.metric!))
  const hasData = series.some(s => s.metric)
  return { series, endMonth, cumulative, avgOcc, hasData }
}

/** 입력 문자열에서 숫자만 뽑아냄 ("4,250,000원" → 4250000) */
export function parseAmount(raw: string) {
  const digits = raw.replace(/[^0-9]/g, '')
  if (!digits) return NaN
  return Number(digits)
}

// 기존 공과금 코드와 같은 기준(ISO/UTC)을 쓴다
export function thisMonthString(now = new Date()) {
  return now.toISOString().slice(0, 7)
}
