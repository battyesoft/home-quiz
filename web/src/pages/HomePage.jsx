import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

// left%, top%, size-px, delay-s, duration-s — mirrors QuizEditor
const BUBBLES = [
  [5, 10, 120, 0, 6],
  [80, 5, 80, 0.8, 7.2],
  [15, 70, 60, 1.6, 5.5],
  [70, 60, 100, 2.4, 8.4],
  [45, 85, 90, 3.2, 6.8],
  [90, 40, 70, 4.0, 7.6],
  [30, 30, 50, 4.8, 5.8],
  [60, 15, 110, 1.2, 9.0],
]

const CARD_GRADIENTS = [
  'linear-gradient(135deg, #e21b3c, #864cbf)',
  'linear-gradient(135deg, #1368ce, #0066ff)',
  'linear-gradient(135deg, #d89e00, #e21b3c)',
  'linear-gradient(135deg, #26890c, #1368ce)',
  'linear-gradient(135deg, #864cbf, #1368ce)',
]

export default function HomePage() {
  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    fetch('/api/quizzes')
      .then(r => r.json())
      .then(data => { setQuizzes(data); setLoading(false) })
      .catch(() => { setError('Could not load quizzes (is the backend running?)'); setLoading(false) })
  }, [])

  const handleDelete = async (quiz) => {
    if (!window.confirm(`Delete "${quiz.title}"? This cannot be undone.`)) return
    setDeletingId(quiz.id)
    try {
      await fetch(`/api/quizzes/${quiz.id}`, { method: 'DELETE' })
      setQuizzes(qs => qs.filter(q => q.id !== quiz.id))
    } catch {
      setError('Delete failed — please try again.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="kq-editor kq-home">
      {/* Floating bubbles — reused from QuizEditor, fixed so they stay on scroll */}
      <div className="kq-bubbles" aria-hidden="true">
        {BUBBLES.map(([left, top, size, delay, duration], i) => (
          <div
            key={i}
            className="kq-bubble"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${size}px`,
              height: `${size}px`,
              animationDelay: `${delay}s`,
              animationDuration: `${duration}s`,
            }}
          />
        ))}
      </div>

      {/* Top bar */}
      <div className="kq-topbar kq-home-topbar">
        <div className="kq-home-logo">🎯 Home Quiz</div>
        <button className="kq-btn kq-btn--new" onClick={() => navigate('/quiz/new')}>
          + New Quiz
        </button>
      </div>

      {/* Page content */}
      <div className="kq-home-content">
        {loading && (
          <div className="kq-home-loading" aria-label="Loading quizzes" aria-busy="true">
            {[1, 2, 3].map(i => (
              <div key={i} className="kq-card-skeleton" />
            ))}
          </div>
        )}

        {error && (
          <div className="kq-error" role="alert">
            {error}
            <p style={{ marginTop: '0.4rem', fontSize: '0.82rem', opacity: 0.75 }}>
              Start the backend: <code>cd backend &amp;&amp; node index.js</code>
            </p>
          </div>
        )}

        {!loading && !error && quizzes.length === 0 && (
          <div className="kq-home-empty">
            <p className="kq-home-empty-text">No quizzes yet — create your first one!</p>
            <button
              className="kq-btn kq-btn--new kq-btn--lg"
              onClick={() => navigate('/quiz/new')}
            >
              + Create Quiz
            </button>
          </div>
        )}

        {!loading && !error && quizzes.length > 0 && (
          <div className="kq-quiz-grid">
            {quizzes.map((quiz, idx) => (
              <div key={quiz.id} className="kq-quiz-card">
                {/* Coloured thumbnail */}
                <div
                  className="kq-quiz-thumb"
                  style={{
                    background: quiz.coverImage
                      ? undefined
                      : CARD_GRADIENTS[idx % CARD_GRADIENTS.length],
                  }}
                >
                  {quiz.coverImage && (
                    <img src={quiz.coverImage} alt="" className="kq-quiz-thumb-img" />
                  )}
                  <span className="kq-quiz-thumb-title">{quiz.title}</span>
                </div>

                {/* Card body */}
                <div className="kq-quiz-body">
                  <p className="kq-quiz-title">{quiz.title}</p>
                  <p className="kq-quiz-count">
                    {quiz.question_count ?? '?'} question{quiz.question_count !== 1 ? 's' : ''}
                  </p>
                  <div className="kq-quiz-actions">
                    <button
                      className="kq-quiz-btn kq-quiz-btn--edit"
                      onClick={() => navigate(`/quiz/${quiz.id}/edit`)}
                    >
                      Edit
                    </button>
                    <button
                      className="kq-quiz-btn kq-quiz-btn--host"
                      onClick={() => navigate(`/host/${quiz.id}`)}
                    >
                      Host
                    </button>
                    <button
                      className="kq-quiz-btn kq-quiz-btn--demo"
                      onClick={() => navigate(`/host/${quiz.id}?demo=true`)}
                      title="Demo — 5 simulated players join automatically"
                    >
                      Demo
                    </button>
                    <button
                      className="kq-quiz-btn kq-quiz-btn--delete"
                      onClick={() => handleDelete(quiz)}
                      disabled={deletingId === quiz.id}
                      title="Delete quiz"
                    >
                      {deletingId === quiz.id ? '…' : '🗑'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
