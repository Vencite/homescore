import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import type { DayPoint } from '../../lib/statistics'

interface Props { data: DayPoint[] }

export function WeekPointsChart({ data }: Props) {
  return (
    <div className="chart-box" aria-label="Punkty dzień po dniu">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={32} />
          <Tooltip
            cursor={{ fill: '#f5f0e0' }}
            formatter={(value) => [`${value} pkt`, 'Punkty']}
            labelFormatter={(label) => `Dzień: ${label}`}
          />
          <Bar dataKey="points" fill="#0a0a0a" radius={[6, 6, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
