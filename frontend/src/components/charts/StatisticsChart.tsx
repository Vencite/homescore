import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { parseISO } from 'date-fns'
import { getMemberColor, memberColorIndex, MEMBER_COLORS } from '../../lib/userDisplay'
import { displayDate } from '../../lib/calendar'
import { formatPoints } from '../../lib/weekScore'
import { formattingLocale } from '../../locales/language'

export default function StatisticsChart({ data, series }: {
  data: Record<string, string | number>[]
  series: [string, string][]
}) {
  const dateTick = new Intl.DateTimeFormat(formattingLocale(), { day: 'numeric', month: 'short' })
  return (
    <>
    <div className="statistics-plot"><ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} accessibilityLayer margin={{ top: 10, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="date" tickFormatter={(value: string) => dateTick.format(parseISO(value))}
          tick={{ fill: 'var(--muted)', fontSize: 12 }} tickMargin={8} tickLine={false} minTickGap={20} />
        <YAxis width={48} domain={[(min) => Math.min(0, min), (max) => Math.max(1, max)]}
          tickFormatter={formatPoints} tick={{ fill: 'var(--muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
        <Tooltip labelFormatter={(value) => displayDate(String(value))}
          contentStyle={{ background: 'var(--surface)', borderColor: 'var(--control-border)' }}
          labelStyle={{ color: 'var(--text)' }}
          itemStyle={{ paddingBlock: 'var(--space-1)' }}
          cursor={{ stroke: 'var(--control-border)' }}
          formatter={(value) => formatPoints(Number(value))} />
        {series.map(([id, name]) => {
          const index = memberColorIndex(id)
          return <Line key={id} type="linear" dataKey={'member:' + id} name={name}
            stroke={getMemberColor(index)} strokeWidth={2} strokeDasharray={['', '5 3', '2 3'][Math.floor(index / MEMBER_COLORS.length) % 3]}
            isAnimationActive={false} dot={data.length <= 7 ? { r: 3 } : false} />
        })}
      </LineChart>
    </ResponsiveContainer></div>
    <ul className="statistics-legend">
      {series.map(([id, name]) => {
        const index = memberColorIndex(id)
        return <li key={id}><svg width="20" height="8" aria-hidden="true">
          <path d="M1 4h18" stroke={getMemberColor(index)} strokeWidth={2}
            strokeDasharray={['', '5 3', '2 3'][Math.floor(index / MEMBER_COLORS.length) % 3]} />
        </svg><span>{name}</span></li>
      })}
    </ul>
    </>
  )
}
