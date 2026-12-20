'use client'

import { useState } from 'react'
import StayChart from './StayChart'
import { formatKRWFull, stayWindow, type StayMetricLike } from '@/lib/stay'

interface Props {
  data: StayMetricLike[]
  thisMonth: string
  defaultWindow?: 6 | 12
  /** 과거 달을 선택해 볼 때 그 달을 창의 끝으로 고정한다(누적·평균·차트 모두). 없으면 이번 달 기준. */
  focusMonth?: string
  /** 지정하면 차트의 각 달 슬롯이 /houses/{houseId}/stay?month= 링크가 된다. */
  houseId?: string
  /** 선택 가능한 가장 이른 달(YYYY-MM). */
  minMonth?: string
}

/**
 * 선택 기간(6·12개월) 상태를 소유하고, 그 기간 기준 요약 카드와 차트를 함께 렌더링한다.
 * 카드 값은 차트와 같은 stayWindow 계산(이번 달 기준 최근 N개월, 값이 있는 달만 평균)을 쓴다.
 */
export default function StayWindowPanel({ data, thisMonth, defaultWindow = 12, focusMonth, houseId, minMonth }: Props) {
  const [windowMonths, setWindowMonths] = useState<6 | 12>(defaultWindow)
  const { cumulative, avgOcc, hasData } = stayWindow(data, { currentMonth: thisMonth, windowMonths, focusMonth })

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
          <p style={{ fontSize: 13, color: '#555', marginBottom: 6 }}>{windowMonths}개월 누적 매출</p>
          <p style={{ fontSize: 19, fontWeight: 600, color: '#fbbf24' }}>{hasData ? formatKRWFull(cumulative) : '—'}</p>
        </div>
        <div style={{ background: '#111118', border: '0.5px solid #1e1e28', borderRadius: 14, padding: 14 }}>
          <p style={{ fontSize: 13, color: '#555', marginBottom: 6 }}>{windowMonths}개월 평균 예약률</p>
          <p style={{ fontSize: 19, fontWeight: 600, color: avgOcc != null ? '#60a5fa' : '#333' }}>
            {avgOcc != null ? `${Math.round(avgOcc)}%` : '—'}
          </p>
        </div>
      </div>

      <StayChart
        data={data}
        thisMonth={thisMonth}
        focusMonth={focusMonth}
        windowMonths={windowMonths}
        onWindowChange={setWindowMonths}
        houseId={houseId}
        minMonth={minMonth}
      />
    </>
  )
}
