'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  formatKRW, formatKRWFull, monthLong, monthShort, stayWindow, thisMonthString,
  type StayMetricLike,
} from '@/lib/stay'

interface Props {
  data: StayMetricLike[]
  thisMonth?: string
  /** 과거 달을 선택해 볼 때 그 달을 창의 끝이자 강조 달로 고정한다. 없으면 기존처럼 이번달 기준. */
  focusMonth?: string
  defaultWindow?: 6 | 12
  /** 지정하면 선택 기간을 외부에서 제어한다(controlled). */
  windowMonths?: 6 | 12
  onWindowChange?: (w: 6 | 12) => void
  /** 지정하면 각 달 슬롯(막대·예약률 점·x축 라벨을 아우르는 세로 영역 전체)이 /houses/{houseId}/stay?month=YYYY-MM 링크가 된다. */
  houseId?: string
  /** 선택 가능한 가장 이른 달(YYYY-MM). 이보다 이른 달 슬롯은 링크하지 않는다. */
  minMonth?: string
}

export default function StayChart({
  data, thisMonth, focusMonth, defaultWindow = 6, windowMonths: controlledWindow, onWindowChange,
  houseId, minMonth,
}: Props) {
  const [internalWindow, setInternalWindow] = useState<6 | 12>(defaultWindow)
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null)
  const windowMonths = controlledWindow ?? internalWindow
  const setWindowMonths = (w: 6 | 12) => {
    if (controlledWindow === undefined) setInternalWindow(w)
    onWindowChange?.(w)
  }

  const currentMonth = thisMonth ?? thisMonthString()
  const highlightMonth = focusMonth ?? currentMonth

  // stayWindow: 창의 끝은 focusMonth 또는 이번달(데이터가 창보다 모두 과거면 마지막 데이터 달)
  const { series, cumulative, avgOcc, hasData } = stayWindow(data, {
    currentMonth,
    windowMonths,
    focusMonth,
  })
  if (!hasData) return null

  const maxRevenue = Math.max(...series.map(s => s.revenue), 1)

  // SVG 좌표계 (UtilityChart와 동일한 규격)
  const W = 300
  const TOP = 18
  const BAR_H = 100
  const BOT = 20
  const H = TOP + BAR_H + BOT
  const padL = 4
  const padR = 4
  const n = series.length
  const colW = (W - padL - padR) / n
  const barW = colW * (n > 8 ? 0.62 : 0.55)
  const baseY = TOP + BAR_H

  const bars = series.map((s, i) => {
    const x = padL + colW * i + (colW - barW) / 2
    const h = s.revenue > 0 ? Math.max((s.revenue / maxRevenue) * BAR_H, 3) : 0
    const cx = padL + colW * i + colW / 2
    const rateY = s.rate != null ? baseY - (Math.max(0, Math.min(100, s.rate)) / 100) * BAR_H : null
    return { ...s, x, h, cx, rateY }
  })

  // 예약률 선 — 값이 없는 달은 선을 끊는다
  const segments: string[][] = []
  let current: string[] = []
  for (const b of bars) {
    if (b.rateY != null) {
      current.push(`${b.cx},${b.rateY}`)
    } else if (current.length > 0) {
      segments.push(current)
      current = []
    }
  }
  if (current.length > 0) segments.push(current)

  const occupancyMonths = series.filter(s => s.rate != null)

  return (
    <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 16, marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
        <p style={{ fontSize: 13, color: '#555' }}>
          {focusMonth && focusMonth !== currentMonth
            ? `${monthLong(focusMonth)} 기준 ${windowMonths}개월 추이`
            : `최근 ${windowMonths}개월 추이`}
        </p>
        <div style={{ display: 'flex', gap: 4 }}>
          {([6, 12] as const).map(w => (
            <button
              key={w}
              type="button"
              onClick={() => setWindowMonths(w)}
              style={{
                background: windowMonths === w ? '#0d1a2e' : 'transparent',
                border: `0.5px solid ${windowMonths === w ? '#1e3a5f' : '#1e1e28'}`,
                color: windowMonths === w ? '#60a5fa' : '#555',
                borderRadius: 8, padding: '4px 9px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              {w}개월
            </button>
          ))}
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          aria-hidden={houseId ? true : undefined}
          style={{ width: '100%', height: 'auto', display: 'block' }}
        >
          {/* 가이드 라인 */}
          {[0.25, 0.5, 0.75, 1].map(r => (
            <line key={r} x1={padL} x2={W - padR} y1={baseY - r * BAR_H} y2={baseY - r * BAR_H}
              stroke="#1e1e28" strokeWidth={0.5} />
          ))}

          {bars.map((b, i) => {
            const isCurrent = b.month === highlightMonth
            const isHovered = b.month === hoveredMonth
            const showLabel = b.revenue > 0 && (i === n - 1 || n <= 6 || i % 2 === n % 2)
            return (
              <g key={b.month}>
                {/* 배경 트랙 */}
                <rect x={b.x} y={TOP} width={barW} height={BAR_H} rx={4} fill="#16161e" />
                {/* 매출 막대 */}
                {b.h > 0 && (
                  <rect x={b.x} y={baseY - b.h} width={barW} height={b.h} rx={4}
                    fill={isCurrent ? '#2563eb' : isHovered ? '#2a4f82' : '#1e3a5f'} opacity={0.9} />
                )}
                {showLabel && (
                  <text x={b.cx} y={baseY - b.h - 4} textAnchor="middle" fontSize={7.5}
                    fill={isCurrent || isHovered ? '#93c5fd' : '#555'}>
                    {formatKRW(b.revenue)}
                  </text>
                )}
                {/* 월 */}
                <text x={b.cx} y={H - 4} textAnchor="middle" fontSize={n > 8 ? 8 : 9}
                  fill={isCurrent ? '#60a5fa' : isHovered ? '#93c5fd' : b.metric ? '#555' : '#333'}>
                  {n > 8 ? monthShort(b.month) : `${Number(b.month.slice(5))}월`}
                </text>
              </g>
            )
          })}

          {/* 예약률 추이선 */}
          {segments.map((seg, i) => (
            seg.length > 1
              ? <polyline key={i} points={seg.join(' ')} fill="none" stroke="#60a5fa" strokeWidth={2}
                  strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
              : <circle key={i} cx={Number(seg[0].split(',')[0])} cy={Number(seg[0].split(',')[1])} r={2.5} fill="#60a5fa" />
          ))}

          {/* 예약률 점 */}
          {occupancyMonths.map(s => {
            const b = bars.find(x => x.month === s.month)!
            const isCurrent = b.month === highlightMonth
            const isHovered = b.month === hoveredMonth
            return (
              <circle key={b.month} cx={b.cx} cy={b.rateY!} r={isCurrent ? 4.5 : isHovered ? 3.6 : 3}
                fill={isCurrent ? '#60a5fa' : isHovered ? '#3b82f6' : '#111118'} stroke="#60a5fa" strokeWidth={1.6} />
            )
          })}

          {/* 강조 달 예약률 라벨 */}
          {(() => {
            const cur = bars.find(b => b.month === highlightMonth && b.rateY != null)
            if (!cur) return null
            const y = cur.rateY! - 7 < TOP + 6 ? cur.rateY! + 13 : cur.rateY! - 7
            return (
              <text x={cur.cx} y={y} textAnchor="middle" fontSize={8.5} fill="#93c5fd">
                {Math.round(cur.rate!)}%
              </text>
            )
          })()}
        </svg>

        {/* 달 선택 터치 영역 — 막대·예약률 점·x축 라벨을 아우르는 세로 슬롯 전체가 그 달 보기 링크 */}
        {houseId && (
          <div style={{ position: 'absolute', inset: 0 }}>
            {bars.map((b, i) => {
              const slotStyle: React.CSSProperties = {
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${((padL + colW * i) / W) * 100}%`,
                width: `${(colW / W) * 100}%`,
              }
              // 고를 수 없는 달(옵션 범위 밖)은 빈 슬롯으로 둔다
              if (minMonth && b.month < minMonth) {
                return <div key={b.month} aria-hidden="true" style={{ ...slotStyle, pointerEvents: 'none' }} />
              }
              const isCurrent = b.month === highlightMonth
              return (
                <Link
                  key={b.month}
                  href={`/houses/${houseId}/stay?month=${b.month}`}
                  scroll={false}
                  aria-label={`${monthLong(b.month)} 보기`}
                  aria-current={isCurrent ? 'page' : undefined}
                  className="stay-chart-slot"
                  style={slotStyle}
                  onMouseEnter={() => setHoveredMonth(b.month)}
                  onMouseLeave={() => setHoveredMonth(prev => (prev === b.month ? null : prev))}
                  onFocus={() => setHoveredMonth(b.month)}
                  onBlur={() => setHoveredMonth(prev => (prev === b.month ? null : prev))}
                />
              )
            })}
          </div>
        )}
      </div>

      {/* 범례 */}
      <div style={{ display: 'flex', gap: 14, marginTop: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 10, height: 10, borderRadius: 2, background: '#1e3a5f' }} />
          <span style={{ fontSize: 12, color: '#555' }}>월 매출</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 18, height: 2, background: '#60a5fa', borderRadius: 1 }} />
          <span style={{ fontSize: 12, color: '#555' }}>예약률</span>
        </div>
        {series.some(s => s.month === highlightMonth) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: '#2563eb' }} />
            <span style={{ fontSize: 12, color: '#60a5fa' }}>
              선택한 달
            </span>
          </div>
        )}
      </div>

      {/* 누적 */}
      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '0.5px solid #1e1e28', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <p style={{ fontSize: 12, color: '#555', marginBottom: 3 }}>{windowMonths}개월 누적 매출</p>
          <p style={{ fontSize: 17, fontWeight: 600, color: '#fbbf24' }}>{formatKRWFull(cumulative)}</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontSize: 12, color: '#555', marginBottom: 3 }}>평균 예약률</p>
          <p style={{ fontSize: 17, fontWeight: 600, color: avgOcc != null ? '#60a5fa' : '#333' }}>
            {avgOcc != null ? `${Math.round(avgOcc)}%` : '—'}
          </p>
        </div>
      </div>
    </div>
  )
}
