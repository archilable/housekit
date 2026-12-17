'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatKRW, formatKRWFull, monthLong, parseAmount, thisMonthString } from '@/lib/stay'

export interface StayRow {
  id: string
  month: string
  revenue: number
  occupancyRate: number | null
  nightsBooked: number | null
  notes: string | null
}

interface Props {
  houseId: string
  months: string[]
  initial: StayRow[]
  thisMonth?: string
}

const inputStyle = {
  width: '100%', background: '#1a1a24', border: '0.5px solid #2a2a38',
  borderRadius: 10, padding: '12px 14px', fontSize: 17, color: '#fff',
  outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' as const,
  display: 'block' as const,
}
const labelStyle = { fontSize: 14, color: '#888', display: 'block', marginBottom: 8 }
const helpStyle = { fontSize: 13, color: '#555', marginTop: 6 }

interface ParsedLine {
  month: string
  revenue: number
  occupancyRate: number | null
  nightsBooked: number | null
}

/** "2026-11 4,250,000 82" / "2026.11 | 4250000 | 82% | 25" 같은 줄을 파싱 */
function parseBulkLine(line: string): ParsedLine | string {
  const match = line.match(/^\s*(\d{4})\s*[-./년]?\s*(\d{1,2})\s*월?/)
  if (!match) return '월을 읽을 수 없어요 (예: 2026-11 4250000 82)'
  const year = Number(match[1])
  const monthNum = Number(match[2])
  if (monthNum < 1 || monthNum > 12) return '월은 1~12 사이여야 해요'
  const month = `${year}-${String(monthNum).padStart(2, '0')}`

  const rest = line.slice(match[0].length)
  const nums = rest.split(/[\s|;,/]+/).filter(Boolean)
  if (nums.length === 0) return `${month}: 매출이 없어요`

  const revenue = parseAmount(nums[0])
  if (!Number.isFinite(revenue)) return `${month}: 매출을 읽을 수 없어요`

  const rateRaw = nums[1] ? parseAmount(String(nums[1]).replace(/%/g, '')) : NaN
  const occupancyRate = Number.isFinite(rateRaw) ? rateRaw : null
  if (occupancyRate != null && (occupancyRate < 0 || occupancyRate > 100)) {
    return `${month}: 예약률은 0~100 사이여야 해요`
  }

  const nightsRaw = nums[2] ? parseAmount(nums[2]) : NaN
  const nightsBooked = Number.isFinite(nightsRaw) ? nightsRaw : null
  if (nightsBooked != null && (nightsBooked < 0 || nightsBooked > 31)) {
    return `${month}: 숙박일수는 0~31 사이여야 해요`
  }

  return { month, revenue, occupancyRate, nightsBooked }
}

export default function StayMetricForm({ houseId, months, initial, thisMonth }: Props) {
  const router = useRouter()
  const currentMonth = thisMonth ?? thisMonthString()

  const [mode, setMode] = useState<'single' | 'bulk'>('single')
  const [month, setMonth] = useState(currentMonth)
  const [revenue, setRevenue] = useState('')
  const [occupancy, setOccupancy] = useState('')
  const [nights, setNights] = useState('')
  const [notes, setNotes] = useState('')
  const [bulkText, setBulkText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  const [rows, setRows] = useState<StayRow[]>(initial)

  function fillFromRow(row: StayRow | undefined) {
    setRevenue(row ? String(row.revenue) : '')
    setOccupancy(row?.occupancyRate != null ? String(row.occupancyRate) : '')
    setNights(row?.nightsBooked != null ? String(row.nightsBooked) : '')
    setNotes(row?.notes ?? '')
  }

  function handleMonthChange(next: string) {
    setMonth(next)
    fillFromRow(rows.find(r => r.month === next))
    setMessage(null)
  }

  function handleEdit(row: StayRow) {
    setMode('single')
    setMonth(row.month)
    fillFromRow(row)
    setMessage(null)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const revenueNumber = parseAmount(revenue)

  // 기준 월 <select>를 연도별로 묶는다 (months는 최신순으로 들어옴)
  const monthGroups = (() => {
    const map = new Map<string, string[]>()
    for (const m of months) {
      const year = m.slice(0, 4)
      const bucket = map.get(year)
      if (bucket) bucket.push(m)
      else map.set(year, [m])
    }
    return [...map.entries()]
  })()

  async function handleSingleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)

    if (!Number.isFinite(revenueNumber)) {
      setMessage({ type: 'error', text: '매출을 원 단위 숫자로 입력해 주세요' })
      return
    }
    const rate = occupancy.trim() === '' ? null : Number(occupancy.replace(/[^0-9.-]/g, ''))
    if (rate != null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
      setMessage({ type: 'error', text: '예약률은 0~100 사이 숫자로 입력해 주세요' })
      return
    }
    const nightCount = nights.trim() === '' ? null : Number(nights.replace(/[^0-9]/g, ''))
    if (nightCount != null && (!Number.isFinite(nightCount) || nightCount < 0 || nightCount > 31)) {
      setMessage({ type: 'error', text: '숙박일수는 0~31 사이 숫자로 입력해 주세요' })
      return
    }

    setBusy(true)
    try {
      const res = await fetch('/api/stay-metric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          houseId,
          month,
          revenue: revenueNumber,
          occupancyRate: rate,
          nightsBooked: nightCount,
          notes: notes.trim() || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ type: 'error', text: data?.error ?? '저장하지 못했어요' })
        return
      }
      const savedId: string = data?.items?.[0]?.id ?? `local-${month}`
      const savedRow: StayRow = {
        id: savedId, month, revenue: revenueNumber,
        occupancyRate: rate, nightsBooked: nightCount, notes: notes.trim() || null,
      }
      setRows(prev => {
        const next = prev.some(r => r.month === month)
          ? prev.map(r => (r.month === month ? { ...savedRow, id: r.id } : r))
          : [...prev, savedRow]
        return next.sort((a, b) => b.month.localeCompare(a.month))
      })
      setMessage({ type: 'ok', text: `${monthLong(month)} 기록을 저장했어요` })
      router.refresh()
    } catch {
      setMessage({ type: 'error', text: '네트워크 오류로 저장하지 못했어요' })
    } finally {
      setBusy(false)
    }
  }

  const parsedLines: ParsedLine[] = []
  const parseErrors: string[] = []
  for (const line of bulkText.split(/\r?\n/)) {
    if (!line.trim()) continue
    const parsed = parseBulkLine(line)
    if (typeof parsed === 'string') parseErrors.push(parsed)
    else parsedLines.push(parsed)
  }

  async function handleBulkSubmit() {
    setMessage(null)
    if (parsedLines.length === 0) {
      setMessage({ type: 'error', text: '저장할 줄이 없어요' })
      return
    }
    if (parseErrors.length > 0) {
      setMessage({ type: 'error', text: '읽지 못한 줄을 먼저 고쳐 주세요' })
      return
    }
    setBusy(true)
    try {
      const res = await fetch('/api/stay-metric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ houseId, items: parsedLines }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ type: 'error', text: data?.error ?? '저장하지 못했어요' })
        return
      }
      const savedItems: { id: string; month: string }[] = Array.isArray(data?.items) ? data.items : []
      setRows(prev => {
        const map = new Map(prev.map(r => [r.month, r]))
        for (const parsed of parsedLines) {
          const saved = savedItems.find(s => s.month === parsed.month)
          map.set(parsed.month, {
            id: saved?.id ?? map.get(parsed.month)?.id ?? `local-${parsed.month}`,
            month: parsed.month,
            revenue: parsed.revenue,
            occupancyRate: parsed.occupancyRate,
            nightsBooked: parsed.nightsBooked,
            notes: map.get(parsed.month)?.notes ?? null,
          })
        }
        return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month))
      })
      setMessage({ type: 'ok', text: `${data.count ?? parsedLines.length}개월 기록을 저장했어요` })
      setBulkText('')
      router.refresh()
    } catch {
      setMessage({ type: 'error', text: '네트워크 오류로 저장하지 못했어요' })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(row: StayRow) {
    if (!confirm(`${monthLong(row.month)} 스테이 기록을 삭제할까요?`)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/stay-metric/${row.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setMessage({ type: 'error', text: data?.error ?? '삭제하지 못했어요' })
        return
      }
      setRows(prev => prev.filter(r => r.id !== row.id))
      setMessage({ type: 'ok', text: `${monthLong(row.month)} 기록을 삭제했어요` })
      router.refresh()
    } catch {
      setMessage({ type: 'error', text: '네트워크 오류로 삭제하지 못했어요' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {/* 입력 모드 전환 */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {([
          { key: 'single', label: '한 달 입력' },
          { key: 'bulk', label: '여러 달 붙여넣기' },
        ] as const).map(tab => (
          <button
            key={tab.key}
            type="button"
            onClick={() => { setMode(tab.key); setMessage(null) }}
            style={{
              flex: 1,
              background: mode === tab.key ? '#0d1a2e' : '#111118',
              border: `0.5px solid ${mode === tab.key ? '#1e3a5f' : '#1e1e28'}`,
              color: mode === tab.key ? '#60a5fa' : '#666',
              borderRadius: 10, padding: '10px 12px', fontSize: 15,
              cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode === 'single' ? (
        <form onSubmit={handleSingleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 월 */}
          <div>
            <label style={labelStyle}>기준 월</label>
            <select name="month" value={month} onChange={e => handleMonthChange(e.target.value)}
              style={{ ...inputStyle, appearance: 'none' as const }}>
              {monthGroups.map(([year, yearMonths]) => (
                <optgroup key={year} label={`${year}년`}>
                  {yearMonths.map(m => (
                    <option key={m} value={m}>
                      {m.replace('-', '년 ')}월{m === currentMonth ? ' (이번달)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {rows.some(r => r.month === month) && (
              <p style={{ ...helpStyle, color: '#34d399' }}>이 달 기록이 있어요 — 저장하면 덮어씁니다</p>
            )}
          </div>

          {/* 매출 */}
          <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <div style={{ width: 32, height: 32, borderRadius: 9, background: '#1f1000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <i className="ti ti-coin" style={{ fontSize: 18, color: '#fbbf24' }} />
              </div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>스테이 매출</span>
            </div>
            <label style={labelStyle}>금액 (원 단위)</label>
            <input
              type="text"
              inputMode="numeric"
              placeholder="4250000"
              value={revenue}
              onChange={e => setRevenue(e.target.value)}
              style={inputStyle}
            />
            <p style={{ ...helpStyle, color: Number.isFinite(revenueNumber) ? '#34d399' : '#555' }}>
              {Number.isFinite(revenueNumber)
                ? `${formatKRWFull(revenueNumber)} · ${formatKRW(revenueNumber)}원`
                : '쉼표 없이 숫자만 입력해도 돼요. 예: 4250000 = 425만원'}
            </p>
          </div>

          {/* 예약률 · 숙박일수 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
              <label style={{ ...labelStyle, fontSize: 13 }}>예약률 (%)</label>
              <input
                type="number"
                inputMode="decimal"
                placeholder="82"
                min="0"
                max="100"
                step="0.1"
                value={occupancy}
                onChange={e => setOccupancy(e.target.value)}
                style={{ ...inputStyle, padding: '10px 12px', fontSize: 16 }}
              />
            </div>
            <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
              <label style={{ ...labelStyle, fontSize: 13 }}>숙박 일수</label>
              <input
                type="number"
                inputMode="numeric"
                placeholder="25"
                min="0"
                max="31"
                value={nights}
                onChange={e => setNights(e.target.value)}
                style={{ ...inputStyle, padding: '10px 12px', fontSize: 16 }}
              />
            </div>
          </div>

          {/* 메모 */}
          <div>
            <label style={labelStyle}>메모 (선택)</label>
            <input
              type="text"
              placeholder="예: 성수기, 리뉴얼 공사 2주"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={inputStyle}
            />
          </div>

          {message && (
            <p style={{ fontSize: 14, color: message.type === 'ok' ? '#34d399' : '#f87171' }}>{message.text}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            style={{
              background: busy ? '#162040' : '#1d4ed8', color: busy ? '#60a5fa' : '#fff',
              border: 'none', borderRadius: 14, padding: '15px', fontSize: 17, fontWeight: 500,
              cursor: busy ? 'not-allowed' : 'pointer', width: '100%', fontFamily: 'inherit',
            }}
          >
            {busy ? '저장 중...' : '저장하기'}
          </button>
        </form>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 16 }}>
            <p style={{ fontSize: 14, color: '#888', marginBottom: 8 }}>한 줄에 한 달씩 붙여넣으세요</p>
            <p style={{ fontSize: 13, color: '#555', marginBottom: 12, lineHeight: 1.6 }}>
              순서: 월 · 매출(원) · 예약률(%) · 숙박일수<br />
              2026-11 4250000 82 25<br />
              2026-10 3980000 78
            </p>
            <textarea
              rows={7}
              placeholder={'2026-11 4250000 82 25\n2026-10 3980000 78\n2026-09 3120000 71'}
              value={bulkText}
              onChange={e => { setBulkText(e.target.value); setMessage(null) }}
              style={{ ...inputStyle, fontSize: 15, lineHeight: 1.7, resize: 'vertical' as const }}
            />
            <p style={{ ...helpStyle, color: parseErrors.length > 0 ? '#f87171' : parsedLines.length > 0 ? '#34d399' : '#555' }}>
              {parseErrors.length > 0
                ? parseErrors.map((err, i) => <span key={i} style={{ display: 'block' }}>• {err}</span>)
                : parsedLines.length > 0
                ? `${parsedLines.length}개월 인식 — ${parsedLines[0].month} ~ ${parsedLines[parsedLines.length - 1].month}`
                : '쉼표·탭·공백 모두 구분자로 인식해요'}
            </p>
          </div>

          {message && (
            <p style={{ fontSize: 14, color: message.type === 'ok' ? '#34d399' : '#f87171' }}>{message.text}</p>
          )}

          <button
            type="button"
            onClick={handleBulkSubmit}
            disabled={busy || parsedLines.length === 0 || parseErrors.length > 0}
            style={{
              background: busy || parsedLines.length === 0 || parseErrors.length > 0 ? '#162040' : '#1d4ed8',
              color: busy || parsedLines.length === 0 || parseErrors.length > 0 ? '#60a5fa' : '#fff',
              border: 'none', borderRadius: 14, padding: '15px', fontSize: 17, fontWeight: 500,
              cursor: busy ? 'not-allowed' : 'pointer', width: '100%', fontFamily: 'inherit',
            }}
          >
            {busy ? '저장 중...' : `${parsedLines.length}개월 저장하기`}
          </button>
        </div>
      )}

      {/* 저장된 기록 */}
      {rows.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <p style={{ fontSize: 13, color: '#444', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>저장된 기록</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map(row => (
              <div key={row.id} style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 17, fontWeight: 500 }}>{monthLong(row.month)}</p>
                    <p style={{ fontSize: 14, color: '#777', marginTop: 4 }}>
                      {formatKRWFull(row.revenue)}
                      {row.occupancyRate != null && <span style={{ color: '#60a5fa' }}> · 예약률 {Math.round(row.occupancyRate)}%</span>}
                      {row.nightsBooked != null && <span> · {row.nightsBooked}일</span>}
                    </p>
                    {row.notes && <p style={{ fontSize: 13, color: '#555', marginTop: 3 }}>{row.notes}</p>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    <button type="button" onClick={() => handleEdit(row)}
                      style={{ background: 'none', border: 'none', color: '#444', cursor: 'pointer', fontSize: 20, padding: 0, display: 'flex' }}>
                      <i className="ti ti-pencil" />
                    </button>
                    <button type="button" onClick={() => handleDelete(row)}
                      style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: 20, padding: 0, display: 'flex' }}>
                      <i className="ti ti-trash" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
