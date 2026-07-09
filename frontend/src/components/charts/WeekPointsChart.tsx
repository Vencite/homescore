import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import type { WeekMemberDayPoint } from '../../lib/statistics'
import type { UserScore } from '../../lib/weekScore'

interface Props {
  data: WeekMemberDayPoint[]
  members: UserScore[]
}

export function WeekPointsChart({ data, members }: Props) {
  return (
    <div className="chart-box" aria-label="Punkty domowników dzień po dniu">
      {members.length > 0 ? (
        <ul className="member-chart-legend" aria-label="Legenda domowników">
          {members.map((member) => (
            <li key={member.userId}>
              <span className="member-color-dot" style={{ backgroundColor: member.color }} aria-hidden="true" />
              {member.userName}
            </li>
          ))}
        </ul>
      ) : null}
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-hairline-soft, #f0f0f0)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={32} />
          <Tooltip
            cursor={{ fill: 'var(--color-surface-card, #f5f0e0)' }}
            formatter={(value, name) => [`${value} pkt`, String(name)]}
            labelFormatter={(label) => `Dzień: ${label}`}
          />
          {members.map((member) => (
            <Bar
              key={member.userId}
              dataKey={member.userId}
              name={member.userName}
              fill={member.color}
              radius={[6, 6, 0, 0]}
              maxBarSize={32}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
