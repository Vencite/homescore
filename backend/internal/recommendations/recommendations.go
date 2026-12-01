package recommendations

import (
	"database/sql"
	"net/http"
	"slices"
	"time"

	"homescore/internal/auth"
	"homescore/internal/scoring"
	"homescore/internal/tasks"
	"homescore/internal/web"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

type Service struct {
	DB       *sql.DB
	Location *time.Location
	Tasks    tasks.Service
}

type Recommendation struct {
	Task       tasks.Task     `json:"task"`
	Status     string         `json:"status"`
	StatusInfo tasks.Status   `json:"statusInfo"`
	Score      float64        `json:"score"`
	Reasons    []string       `json:"reasons"`
	Room       tasks.Room     `json:"room"`
	Category   tasks.Category `json:"category"`
	Mode       string         `json:"mode"`
}

type backlog struct{ overdue, veryOverdue, noHistory int }

var base = map[string]int{
	"very_overdue": 1000, "overdue": 600, "should_do": 400, "no_history": 300, "soon": 200, "ok": 100, "on_demand": 50,
}
var statusReasons = map[string]string{
	"very_overdue": "mocno zaległe", "overdue": "zaległe", "should_do": "warto zrobić", "no_history": "brak historii",
}
var typeReasons = map[string]string{
	"quick": "szybkie zadanie", "big": "duże zadanie", "seasonal": "sezonowe",
}

func (s Service) Register(mux *http.ServeMux, require func(web.Handler) http.Handler) {
	mux.Handle("GET /api/recommendations", require(s.list))
}

func (s Service) list(_ http.ResponseWriter, r *http.Request) (any, error) {
	query := r.URL.Query()
	mode := query.Get("mode")
	if mode == "" {
		mode = "fifteen_minutes"
	}
	switch mode {
	case "five_minutes", "fifteen_minutes", "thirty_minutes", "max_points", "most_neglected", "one_big", "weekend":
	default:
		return nil, web.BadRequest("Nieznany tryb sugestii.")
	}
	now := time.Now().In(s.Location)
	dates := scoring.Dates(now)
	active, err := s.Tasks.List(r.Context(), false, now)
	if err != nil {
		return nil, err
	}
	var missing float64
	if mode == "max_points" {
		summary, err := scoring.ReadSummary(r.Context(), s.DB, dates)
		if err != nil {
			return nil, err
		}
		if summary.Target != nil {
			missing = max(0, *summary.Target-summary.Members[auth.Current(r).ID].Goal)
		}
	}
	suggestions := rank(active, mode, missing, query.Get("includeDone") == "true")
	return suggestions, nil
}

func rank(active []tasks.Task, mode string, missing float64, includeDone bool) []Recommendation {
	rooms := make(map[string]backlog)
	for _, task := range active {
		room := rooms[task.Room]
		switch task.Status.Name {
		case "very_overdue":
			room.veryOverdue++
		case "overdue", "should_do":
			room.overdue++
		case "no_history":
			room.noHistory++
		}
		rooms[task.Room] = room
	}
	result := make([]Recommendation, 0, len(active))
	for _, task := range active {
		status := task.Status.Name
		room := rooms[task.Room]
		score := float64(base[status] + min(room.veryOverdue*40+room.overdue*20+room.noHistory*10, 300))
		score += min(task.Points, 50) * 2
		reasons := []string{}
		if reason := statusReasons[status]; reason != "" {
			reasons = append(reasons, reason)
		}
		if task.Cadence == "on_demand" {
			reasons = append(reasons, "zadanie na żądanie")
		}
		if task.Points >= 5 {
			reasons = append(reasons, "dużo punktów")
		}
		if room.veryOverdue+room.overdue >= 3 {
			reasons = append(reasons, "pomieszczenie ma dużo zaległości")
		}
		score += modeWeight(task, mode, missing)
		if mode == "max_points" && missing > 0 {
			reasons = append(reasons, "brakuje punktów do celu")
		}
		if reason := typeReasons[task.Type]; reason != "" {
			reasons = append(reasons, reason)
		}
		if !includeDone && task.DoneToday {
			score -= 1500
			reasons = append(reasons, "wykonane dzisiaj")
		}
		result = append(result, Recommendation{task, status, task.Status, max(0, score), reasons, task.Expand.Room, task.Expand.Category, mode})
	}
	polish := collate.New(language.Polish)
	slices.SortFunc(result, func(a, b Recommendation) int {
		switch {
		case a.Score > b.Score:
			return -1
		case a.Score < b.Score:
			return 1
		case a.StatusInfo.UrgencyScore != b.StatusInfo.UrgencyScore:
			return b.StatusInfo.UrgencyScore - a.StatusInfo.UrgencyScore
		case a.Task.Points > b.Task.Points:
			return -1
		case a.Task.Points < b.Task.Points:
			return 1
		default:
			return polish.CompareString(a.Task.Name, b.Task.Name)
		}
	})
	return result
}

func modeWeight(task tasks.Task, mode string, missing float64) float64 {
	quick, big, seasonal := task.Type == "quick", task.Type == "big", task.Type == "seasonal"
	onDemand := task.Cadence == "on_demand"
	overdue := task.Status.Name == "overdue" || task.Status.Name == "very_overdue"
	var score float64
	switch mode {
	case "five_minutes":
		if !quick {
			return -300
		}
		if onDemand {
			return -50
		}
	case "fifteen_minutes":
		if quick {
			score += 80
		}
		if big && overdue {
			score += 100
		}
	case "thirty_minutes":
		if task.Type == "normal" {
			score += 60
		}
		if big && overdue {
			score += 120
		}
		if quick {
			score += 20
		}
	case "max_points":
		if missing > 0 {
			return min(task.Points, missing) * 5
		}
		return task.Points * 2
	case "most_neglected":
		switch task.Status.Name {
		case "very_overdue":
			return 400
		case "overdue":
			return 250
		case "no_history":
			return 120
		case "ok":
			return -400
		}
	case "one_big":
		switch {
		case big:
			return 300
		case seasonal:
			return 150
		case onDemand && task.Points >= 5:
			return 120
		case quick:
			return -300
		default:
			return -100
		}
	case "weekend":
		if big {
			score += 150
		}
		if seasonal {
			score += 120
		}
		if overdue {
			score += 120
		}
		if quick {
			score -= 80
		}
	}
	return score
}
