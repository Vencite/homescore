import { useState } from 'react'
import { Search, ArrowRight } from 'lucide-react'
import { useRecommendations, type TimeLimit } from '../lib/recommendations'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { useScores } from '../lib/weekScore'
import { ActivityRow, QueryState, ScoreCards, TaskRow } from '../components/ui/JournalRows'

export function DashboardView({
  householdId,
  onSearch,
  onNavigate,
}: {
  householdId: string
  onSearch: () => void
  onNavigate: (path: string) => void
}) {
  const [minutes, setMinutes] = useState<TimeLimit>('15')
  const suggestions = useRecommendations(minutes)
  const members = useHouseholdMembers(householdId)
  const scores = useScores()
  const logs = useTaskLogs(householdId)
  const recent = logs.data?.filter((log) => !log.planned).slice(0, 4)
  return (
    <div className="stack">
      <button className="search-launch" onClick={onSearch}>
        <Search /> Szukaj zadania…
      </button>
      <section>
        <header className="section-head">
          <h2>Ten tydzień</h2>
          <button className="link" onClick={() => onNavigate('/tydzien')}>
            Pełny tydzień <ArrowRight />
          </button>
        </header>
        {members.isSuccess && scores.isSuccess ? (
          <ScoreCards members={members.data} summary={scores.data} />
        ) : (
          <QueryState
            failed={members.isError || scores.isError}
            retry={() => {
              void members.refetch()
              void scores.refetch()
            }}
          />
        )}
      </section>
      <div className="dashboard-columns">
        <section className="card">
          <h2>Masz chwilę?</h2>
          <div className="segments">
            {(['5', '15', '30'] as const).map((time) => (
              <button key={time} aria-pressed={minutes === time} onClick={() => setMinutes(time)}>
                Do {time} min
              </button>
            ))}
          </div>
          {!suggestions.isSuccess ? (
            <QueryState failed={suggestions.isError} retry={suggestions.refetch} />
          ) : suggestions.data.length ? (
            <ul>
              {suggestions.data.slice(0, 3).map(({ task, reasons }) => (
                <TaskRow key={task.id} task={task} metadata={reasons[0]} />
              ))}
            </ul>
          ) : (
            <p>Brak sugestii do {minutes} minut. Możesz wybrać inny limit.</p>
          )}
          <button className="link" onClick={() => onNavigate('/zadania')}>
            Wszystkie zadania <ArrowRight />
          </button>
        </section>
        <section className="card">
          <h2>Ostatnia aktywność</h2>
          {!logs.isSuccess ? (
            <QueryState failed={logs.isError} retry={logs.refetch} />
          ) : recent?.length ? (
            <ul>
              {recent.map((log) => (
                <ActivityRow key={log.id} log={log} today={scores.data?.today} />
              ))}
            </ul>
          ) : (
            <p>Pierwsze wykonanie pojawi się tutaj.</p>
          )}
          <button className="link" onClick={() => onNavigate('/historia')}>
            Cała historia <ArrowRight />
          </button>
        </section>
      </div>
    </div>
  )
}
