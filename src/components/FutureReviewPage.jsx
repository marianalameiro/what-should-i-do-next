import FreeLists from './FreeLists'

function readNewReviews() {
  try {
    const saved = JSON.parse(localStorage.getItem('weekly-reviews') || '[]')
    if (!Array.isArray(saved)) return []
    return saved
      .filter(review => review?.source === 'questionnaire' && Number.isFinite(Number(review.createdAt)))
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
  } catch {
    return []
  }
}

export default function FutureReviewPage() {
  const reviews = readNewReviews()

  return (
    <div className="fade-in">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: '1.7rem', fontWeight: 800, letterSpacing: -0.8, color: 'var(--gray-900)', marginBottom: 2 }}>Futuro</h1>
        <p style={{ color: 'var(--gray-500)', fontSize: 'var(--t-body)', margin: 0 }}>Planos e revisões para as próximas semanas.</p>
      </div>

      <FreeLists />

      <section className="card" style={{ marginTop: 24 }}>
        <div className="card-header"><span className="card-title">Revisões semanais</span></div>
        <div className="card-body">
          {reviews.length === 0 ? (
            <p style={{ color: 'var(--gray-500)', fontSize: 'var(--t-body)', margin: 0 }}>
              Ainda não há revisões. Faz a primeira no Diário de Bordo.
            </p>
          ) : reviews.map(review => (
            <article key={review.id} style={{ border: '1px solid var(--gray-100)', borderRadius: 'var(--r)', padding: 14, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                <strong style={{ color: 'var(--gray-800)', fontSize: 'var(--t-body)' }}>Revisão semanal</strong>
                <span style={{ color: 'var(--gray-400)', fontSize: 'var(--t-caption)', flexShrink: 0 }}>{review.date}</span>
              </div>
              {(Array.isArray(review.questions) ? review.questions : []).map((item, index) => (
                <div key={`${review.id}-${index}`} style={{ marginBottom: index === review.questions.length - 1 ? 0 : 10 }}>
                  <p style={{ color: 'var(--gray-500)', fontSize: 'var(--t-caption)', margin: '0 0 3px' }}>{item.prompt}</p>
                  <p style={{ color: 'var(--gray-800)', fontSize: 'var(--t-body)', fontWeight: 600, margin: 0 }}>{item.answer}</p>
                </div>
              ))}
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
