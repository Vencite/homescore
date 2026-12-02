import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getMemberColor, memberColorIndex, MEMBER_COLORS } from '../../lib/userDisplay'
import { displayDate } from '../../lib/calendar'


export default function StatisticsChart({ data, series }: {
  data: Record<string, string | number>[]
  series: [string, string][]
}) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} accessibilityLayer>
        <CartesianGrid stroke="#e5e0eb" vertical={false} />
        <XAxis dataKey="date" tickFormatter={displayDate} minTickGap={28} />
        <YAxis width={48} />
        <Tooltip labelFormatter={(value) => displayDate(String(value))} />
        <Legend />
        {series.map(([id, name]) => {
          const index = memberColorIndex(id)
          return <Line key={id} type="linear" dataKey={'member:' + id} name={name}
            stroke={getMemberColor(index)} strokeWidth={2} strokeDasharray={['', '5 3', '2 3'][Math.floor(index / MEMBER_COLORS.length) % 3]}
            isAnimationActive={false} dot={false} />
        })}
      </LineChart>
    </ResponsiveContainer>
  )
}
