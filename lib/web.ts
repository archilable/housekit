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

/**
 * 숙소 주소 → 아임웹 사이트(siteKey) 매칭표.
 * House.address는 브랜드명 없이 지번·도로명 주소만 들어 있어서, 주소에 늘 들어 있는
 * 도로명+번지(공백 제거 후)로 찾는다. 브랜드명이 주소·상세주소에 들어 있으면 그것도 받는다.
 * 노모어(서울 홍연8길)·모여집(연희로31길)·아키레이블 작업실(가좌로)처럼 연결된 아임웹 사이트가
 * 없는 집은 여기에 없으므로 매칭이 null이 된다.
 */
const HOUSE_SITE_PATTERNS: Array<{ siteKey: string; patterns: string[] }> = [
  { siteKey: 'zeroplace', patterns: ['일락골길367-19', '제로플레이스'] },
  { siteKey: 'soohwarim', patterns: ['일락골길368-10', '수화림'] },
  { siteKey: 'jocheonmasil', patterns: ['신촌북3길22', '조천마실'] },
  { siteKey: 'blindwhale', patterns: ['조천7길19-12', '눈먼고래'] },
]

const normalizeAddress = (value: string) => value.replace(/[\s,]/g, '').toLowerCase()

/** 숙소 주소로 아임웹 사이트 키를 찾는다. 연결된 사이트가 없으면 null. */
export function siteKeyForHouseAddress(address?: string | null, addressDetail?: string | null): string | null {
  const haystack = normalizeAddress(`${address ?? ''} ${addressDetail ?? ''}`)
  if (!haystack) return null
  for (const { siteKey, patterns } of HOUSE_SITE_PATTERNS) {
    if (patterns.some(p => haystack.includes(normalizeAddress(p)))) return siteKey
  }
  return null
}

/** 숙소 주소로 아임웹 사이트 메타(이름·태그)를 찾는다. 연결된 사이트가 없으면 null. */
export function webSiteForHouse(address?: string | null, addressDetail?: string | null): WebSiteMeta | null {
  const key = siteKeyForHouseAddress(address, addressDetail)
  if (!key) return null
  return WEB_SITES.find(site => site.key === key) ?? null
}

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

export interface WebSiteMonthPoint {
  month: string // "2026-12"
  visitors: number
  pageViews: number
  days: number
  lastDay: number | null // 그 달 마지막 자료일(1~31)
}

/**
 * 한 사이트의 월별 합계를 만든다(숙소별 화면용).
 * rows에는 여러 달치가 섞여 있어도 되고, 다른 사이트 행이 섞여 있어도 siteKey로 걸러 낸다.
 * 자료가 없는 달은 Map에 없다.
 */
export function summarizeWebSiteMonths(siteKey: string, rows: WebMetricLike[]): Map<string, WebSiteMonthPoint> {
  const acc = new Map<string, { visitors: number; pageViews: number; dates: Set<string> }>()
  for (const row of rows) {
    if (row.siteKey !== siteKey) continue
    if (typeof row.date !== 'string' || row.date.length < 10) continue
    const month = row.date.slice(0, 7)
    let bucket = acc.get(month)
    if (!bucket) {
      bucket = { visitors: 0, pageViews: 0, dates: new Set() }
      acc.set(month, bucket)
    }
    bucket.visitors += row.visitors || 0
    bucket.pageViews += row.pageViews || 0
    bucket.dates.add(row.date)
  }

  const out = new Map<string, WebSiteMonthPoint>()
  for (const [month, bucket] of acc) {
    const dates = [...bucket.dates].sort()
    const lastDate = dates[dates.length - 1] ?? null
    out.set(month, {
      month,
      visitors: bucket.visitors,
      pageViews: bucket.pageViews,
      days: dates.length,
      lastDay: lastDate ? Number(lastDate.slice(8, 10)) : null,
    })
  }
  return out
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
