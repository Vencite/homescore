import {
  Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import type { MonthSummary } from '../../lib/statistics'

interface Props { data: MonthSummary['daily']; monthLabel: string }

export function MonthPointsChart({ data, monthLabel }: Props) {
  return (
    <div className="chart-box" aria-label={`Punkty w miesiącu ${monthLabel}`}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval={3} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={32} />
          <Tooltip
            formatter={(value) => [`${value} pkt`, 'Punkty']}
            labelFormatter={(label) => `Dzień: ${label}`}
          />
          <Line type="monotone" dataKey="points" stroke="#0a0a0a" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
