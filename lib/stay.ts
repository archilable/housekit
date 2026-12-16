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

export function averageOccupancy(data: StayMetricLike[]) {
  const rates = data.map(d => d.occupancyRate).filter((r): r is number => r != null)
  if (rates.length === 0) return null
  return rates.reduce((a, b) => a + b, 0) / rates.length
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
