import { CheckCircle2, Home, Sparkles } from 'lucide-react'
import { pocketBaseUrl } from './lib/pocketbase'

function App() {
  return (
    <main className="home-page">
      <section className="home-hero" aria-labelledby="homescore-title">
        <div className="home-copy">
          <p className="eyebrow">Prywatny domowy system punktów</p>
          <h1 id="homescore-title">HomeScore</h1>
          <p className="lead">
            Aplikacja do domowych obowiązków, punktów, historii wykonania i
            przyszłych rekomendacji co najlepiej zrobić teraz.
          </p>
          <div className="status-row" aria-label="Status etapu projektu">
            <span>
              <CheckCircle2 aria-hidden="true" />
              Etap 1: szkielet aplikacji
            </span>
            <span>
              <Home aria-hidden="true" />
              PocketBase: {pocketBaseUrl}
            </span>
          </div>
        </div>

        <div className="preview-card" aria-label="Zakres MVP">
          <div className="preview-icon">
            <Sparkles aria-hidden="true" />
          </div>
          <h2>Start bez tabeli</h2>
          <p>
            Najpierw stabilny fundament: frontend, PocketBase, Docker Compose i
            dokumentacja. Logowanie, zadania i rekomendacje przyjdą w kolejnych
            etapach.
          </p>
        </div>
      </section>
    </main>
  )
}

export default App
