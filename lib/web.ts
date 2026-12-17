// 웹 방문자(아임웹 기간별 분석 > 일별) 사이트 메타데이터와 월 합산 헬퍼

export interface WebSiteMeta {
  key: string
  name: string
  tag: '숙소' | '브랜드'
}

/** 표시 순서 = 숙소 4곳 → 브랜드 */
export const WEB_SITES: WebSiteMeta[] = [
  { key: 'zeroplace', name: '제로플레이스', tag: '숙소' },
  { key: 'soohwarim', name: '수화림', tag: '숙소' },
  { key: 'jocheonmasil', name: '조천마실', tag: '숙소' },
  { key: 'blindwhale', name: '눈먼고래', tag: '숙소' },
  { key: 'archilable', name: '아키레이블', tag: '브랜드' },
]

/** 웹 방문자 기록이 시작되는 달 */
export const WEB_METRICS_START_MONTH = '2026-01'

export interface WebMetricLike {
  siteKey: string
  date: string // "YYYY-MM-DD"
  visitors: number
  pageViews: number
}

export interface WebSiteSummary {
  key: string
  name: string
  tag: '숙소' | '브랜드'
  visitors: number
  pageViews: number
  days: number
  lastDate: string | null
}

export interface WebMonthSummary {
  month: string // "2026-12"
  sites: WebSiteSummary[]
  visitors: number // 5개 사이트 단순 합산
  pageViews: number
  days: number // 사이트별 자료일수 중 최대값
  firstDate: string | null
  lastDate: string | null
  lastDay: number | null // 마지막 데이터 날짜의 일(1~31)
}

/**
 * 선택한 달(`${month}-`로 시작하는 date)의 행만 모아 사이트별로 합산한다.
 * 그 달에 행이 하나도 없으면 null.
 */
export function summarizeWebMonth(month: string, rows: WebMetricLike[]): WebMonthSummary | null {
  const prefix = `${month}-`
  const inMonth = rows.filter(r => typeof r.date === 'string' && r.date.startsWith(prefix))
  if (inMonth.length === 0) return null

  const bySite = new Map<string, { visitors: number; pageViews: number; dates: Set<string> }>()
  for (const r of inMonth) {
    let acc = bySite.get(r.siteKey)
    if (!acc) {
      acc = { visitors: 0, pageViews: 0, dates: new Set() }
      bySite.set(r.siteKey, acc)
    }
    acc.visitors += r.visitors || 0
    acc.pageViews += r.pageViews || 0
    acc.dates.add(r.date)
  }

  const sites: WebSiteSummary[] = WEB_SITES.map(meta => {
    const acc = bySite.get(meta.key)
    const dates = acc ? [...acc.dates].sort() : []
    return {
      key: meta.key,
      name: meta.name,
      tag: meta.tag,
      visitors: acc?.visitors ?? 0,
      pageViews: acc?.pageViews ?? 0,
      days: dates.length,
      lastDate: dates.length > 0 ? dates[dates.length - 1] : null,
    }
  })

  const allDates = [...new Set(inMonth.map(r => r.date))].sort()
  const firstDate = allDates[0] ?? null
  const lastDate = allDates[allDates.length - 1] ?? null
  const lastDay = lastDate ? Number(lastDate.slice(8, 10)) : null

  return {
    month,
    sites,
    visitors: sites.reduce((sum, s) => sum + s.visitors, 0),
    pageViews: sites.reduce((sum, s) => sum + s.pageViews, 0),
    days: Math.max(...sites.map(s => s.days), 0),
    firstDate,
    lastDate,
    lastDay: Number.isFinite(lastDay) ? lastDay : null,
  }
}
