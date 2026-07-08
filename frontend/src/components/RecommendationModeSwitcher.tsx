import {
  RECOMMENDATION_MODES,
  getRecommendationModeLabel,
  type RecommendationMode,
} from '../lib/recommendations'

interface RecommendationModeSwitcherProps {
  value: RecommendationMode
  onChange: (mode: RecommendationMode) => void
}

export function RecommendationModeSwitcher({ value, onChange }: RecommendationModeSwitcherProps) {
  return (
    <div className="mode-switcher" role="tablist" aria-label="Tryby rekomendacji">
      {RECOMMENDATION_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          role="tab"
          aria-selected={mode === value}
          className={`mode-chip${mode === value ? ' is-active' : ''}`}
          onClick={() => onChange(mode)}
        >
          {getRecommendationModeLabel(mode)}
        </button>
      ))}
    </div>
  )
}
