import { createClient } from '@libsql/client'
import { shiftMonth } from '@/lib/stay'
import { webSiteForHouse } from '@/lib/web'

// 클라이언트 재사용 — warm 함수 인스턴스에서 재연결 없이 사용
const g = globalThis as any
if (!g.__tursoClient) {
  g.__tursoClient = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN,
  })
}
const client = g.__tursoClient

// 데이터 메모리 캐시 — warm 함수에서 DB 쿼리 없이 즉시 응답
const dataCache: Record<string, { data: any; ts: number }> = g.__houseDataCache ?? {}
g.__houseDataCache = dataCache
const CACHE_TTL = 5 * 60_000 // 5분

export async function getHousePageData(id: string) {
  // 캐시 히트 시 즉시 반환
  const cached = dataCache[id]
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

      // 6개 쿼리를 한 번의 HTTP 요청으로 전송 (batch)
      const results = await client.batch([
        // 0. House 기본 정보 + 카운트
        {
          sql: `SELECT id, address, addressDetail, houseType, buildYear,
                  landArea, buildArea, exclusiveArea, area,
                  (SELECT COUNT(*) FROM Inventory WHERE houseId = House.id) as inventoryCount,
                  (SELECT COUNT(*) FROM History WHERE houseId = House.id) as historyCount,
                  (SELECT COUNT(*) FROM DoctorHistory WHERE houseId = House.id) as doctorCount
                FROM House WHERE id = ?`,
          args: [id],
        },
        // 1. 설비 (contactImageBase64 제외 — 이미지 수 MB 로딩 방지)
        {
          sql: `SELECT id, category, name, brand, model, installedAt, warrantyMonths,
                  notes, sortOrder, contactName, contactPhone, contactCompany, houseId
                FROM Inventory WHERE houseId = ? ORDER BY sortOrder ASC, installedAt DESC LIMIT 50`,
          args: [id],
        },
        // 2. 이력 (이미지 제외, inventory JOIN)
        {
          sql: `SELECT h.id, h.title, h.category, h.doneAt, h.cost, h.description,
                  h.company, h.contactName, h.contactPhone, h.contactCompany,
                  h.hasEstimate, h.hasContract,
                  i.id as inv_id, i.name as inv_name, i.category as inv_category
                FROM History h
                LEFT JOIN Inventory i ON h.inventoryId = i.id
                WHERE h.houseId = ? ORDER BY h.doneAt DESC LIMIT 50`,
          args: [id],
        },
        // 3. 공과금
        {
          sql: `SELECT id, houseId, month, electric, water, gas, telecom, createdAt, updatedAt
                FROM Utility WHERE houseId = ? ORDER BY month DESC LIMIT 12`,
          args: [id],
        },
        // 4. 닥터 이력 (imageBase64 제외 — 카드 펼칠 때 별도 로드)
        {
          sql: `SELECT id, description, result, createdAt, houseId, resolved, resolvedAt
                FROM DoctorHistory WHERE houseId = ? ORDER BY createdAt DESC LIMIT 20`,
          args: [id],
        },
        // 5. 시세
        {
          sql: `SELECT * FROM Valuation WHERE houseId = ? LIMIT 1`,
          args: [id],
        },
      ], 'read')

      const houseRow = results[0].rows[0]
      if (!houseRow) return null

      const house = {
        id: String(houseRow.id),
        address: String(houseRow.address),
        addressDetail: houseRow.addressDetail ? String(houseRow.addressDetail) : null,
        houseType: String(houseRow.houseType),
        buildYear: houseRow.buildYear != null ? Number(houseRow.buildYear) : null,
        landArea: houseRow.landArea != null ? Number(houseRow.landArea) : null,
        buildArea: houseRow.buildArea != null ? Number(houseRow.buildArea) : null,
        exclusiveArea: houseRow.exclusiveArea != null ? Number(houseRow.exclusiveArea) : null,
        area: houseRow.area != null ? Number(houseRow.area) : null,
        _count: {
          inventories: Number(houseRow.inventoryCount),
          histories: Number(houseRow.historyCount),
          doctorHistories: Number(houseRow.doctorCount),
        },
      }

      const inventoryData = results[1].rows.map((r: any) => ({
        id: String(r.id),
        category: String(r.category),
        name: String(r.name),
        brand: r.brand ? String(r.brand) : null,
        model: r.model ? String(r.model) : null,
        installedAt: r.installedAt ? new Date(String(r.installedAt)) : null,
        warrantyMonths: r.warrantyMonths != null ? Number(r.warrantyMonths) : null,
        notes: r.notes ? String(r.notes) : null,
        sortOrder: Number(r.sortOrder ?? 0),
        contactName: r.contactName ? String(r.contactName) : null,
        contactPhone: r.contactPhone ? String(r.contactPhone) : null,
        contactCompany: r.contactCompany ? String(r.contactCompany) : null,
        contactImageBase64: null,
        houseId: String(r.houseId),
      }))

      const historyData = results[2].rows.map((r: any) => ({
        id: String(r.id),
        title: String(r.title),
        category: String(r.category),
        doneAt: new Date(String(r.doneAt)),
        cost: r.cost != null ? Number(r.cost) : null,
        description: r.description ? String(r.description) : null,
        company: r.company ? String(r.company) : null,
        contactName: r.contactName ? String(r.contactName) : null,
        contactPhone: r.contactPhone ? String(r.contactPhone) : null,
        contactCompany: r.contactCompany ? String(r.contactCompany) : null,
        hasEstimate: Boolean(r.hasEstimate),
        hasContract: Boolean(r.hasContract),
        inventory: r.inv_id ? { id: String(r.inv_id), name: String(r.inv_name), category: String(r.inv_category) } : null,
      }))

      const utilityData = results[3].rows.map((r: any) => ({
        id: String(r.id),
        houseId: String(r.houseId),
        month: String(r.month),
        electric: r.electric != null ? Number(r.electric) : null,
        water: r.water != null ? Number(r.water) : null,
        gas: r.gas != null ? Number(r.gas) : null,
        telecom: r.telecom != null ? Number(r.telecom) : null,
        createdAt: new Date(String(r.createdAt)),
        updatedAt: new Date(String(r.updatedAt)),
      }))

      const doctorData = results[4].rows.map((r: any) => ({
        id: String(r.id),
        houseId: String(r.houseId),
        description: r.description ? String(r.description) : null,
        imageBase64: null, // 카드 펼칠 때 /api/doctor/[id] 로 별도 로드
        result: String(r.result),
        createdAt: new Date(String(r.createdAt)),
        resolved: Boolean(r.resolved),
        resolvedAt: r.resolvedAt ? new Date(String(r.resolvedAt)) : null,
      }))

      const valRow = results[5].rows[0]
      const valuationData = valRow ? {
        id: String(valRow.id),
        houseId: String(valRow.houseId),
        landPrice: valRow.landPrice != null ? Number(valRow.landPrice) : null,
        landArea: valRow.landArea != null ? Number(valRow.landArea) : null,
        landShare: valRow.landShare != null ? Number(valRow.landShare) : null,
        buildCostPerSqm: valRow.buildCostPerSqm != null ? Number(valRow.buildCostPerSqm) : null,
        buildArea: valRow.buildArea != null ? Number(valRow.buildArea) : null,
        deprRate: valRow.deprRate != null ? Number(valRow.deprRate) : null,
        officialPrice: valRow.officialPrice != null ? Number(valRow.officialPrice) : null,
        priceRatio: valRow.priceRatio != null ? Number(valRow.priceRatio) : null,
        updatedAt: new Date(String(valRow.updatedAt)),
        createdAt: new Date(String(valRow.createdAt)),
      } : null

  const result = { house, inventoryData, historyData, utilityData, doctorData, valuationData,
    // 주소로 아임웹 사이트가 연결된 숙소만 웹 방문자 카드를 보여 준다(사이트 이름은 카드 부제)
    webSite: null as null | { name: string },
    webVisitors: null as null | {
    siteName: string
    month: string
    visitors: number
    pageViews: number
    lastDay: number | null
    prevVisitors: number | null
  } }

  // 웹 방문자 요약 — 주소로 아임웹 사이트가 연결된 숙소만. WebMetric 테이블이 없어도 나머지 화면은 그대로.
  const webSite = webSiteForHouse(house.address, house.addressDetail)
  if (webSite) {
    result.webSite = { name: webSite.name }
    const thisMonth = new Date().toISOString().slice(0, 7)
    const prevMonth = shiftMonth(thisMonth, -1)
    try {
      const webRes = await client.execute({
        sql: `SELECT date, visitors, pageViews FROM WebMetric WHERE siteKey = ? AND date >= ? AND date <= ? ORDER BY date ASC`,
        args: [webSite.key, `${prevMonth}-01`, `${thisMonth}-31`],
      })
      const byMonth = new Map<string, { visitors: number; pageViews: number; lastDay: number | null }>()
      for (const row of webRes.rows) {
        const date = String(row.date)
        const month = date.slice(0, 7)
        const bucket = byMonth.get(month) ?? { visitors: 0, pageViews: 0, lastDay: null }
        bucket.visitors += Number(row.visitors ?? 0)
        bucket.pageViews += Number(row.pageViews ?? 0)
        bucket.lastDay = Number(date.slice(8, 10))
        byMonth.set(month, bucket)
      }
      const current = byMonth.get(thisMonth)
      if (current) {
        result.webVisitors = {
          siteName: webSite.name,
          month: thisMonth,
          visitors: current.visitors,
          pageViews: current.pageViews,
          lastDay: current.lastDay,
          prevVisitors: byMonth.get(prevMonth)?.visitors ?? null,
        }
      }
    } catch {
      // WebMetric 테이블이 아직 없거나 조회에 실패해도 집 화면은 그대로 보여 준다
    }
  }

  dataCache[id] = { data: result, ts: Date.now() }
  return result
}

// mutations 후 캐시 무효화
export function invalidateHouseCache(id: string) {
  delete dataCache[id]
}
