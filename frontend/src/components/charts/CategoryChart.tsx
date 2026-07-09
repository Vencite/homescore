import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid, Cell,
} from 'recharts'
import type { CategoryScore } from '../../lib/weekScore'
import { categoryKindLabels } from '../../lib/tasks'

const KIND_COLORS: Record<string, string> = {
  cleaning: '#1a3a3a',
  cooking: '#ff4d8b',
  pets: '#b8a4ed',
  other: '#e8b94a',
}

interface Props { data: CategoryScore[] }

export function CategoryChart({ data }: Props) {
  const rows = data.map((c) => ({
    kind: c.kind,
    label: categoryKindLabels[c.kind],
    points: c.points,
    tasks: c.tasksCount,
  }))
  return (
    <div className="chart-box" aria-label="Punkty według kategorii">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 16, left: 24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
          <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} fontSize={12} width={80} />
          <Tooltip
            cursor={{ fill: '#f5f0e0' }}
            formatter={(value, _name, props) => [`${value} pkt`, `Punkty (${props.payload.tasks} zadań)`]}
          />
          <Bar dataKey="points" radius={[0, 6, 6, 0]} maxBarSize={28}>
            {rows.map((r) => (
              <Cell key={r.kind} fill={KIND_COLORS[r.kind] ?? '#0a0a0a'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
