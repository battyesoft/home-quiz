import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

export default function HomePage() {
  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    fetch('/api/quizzes')
      .then(r => r.json())
      .then(data => { setQuizzes(data); setLoading(false) })
      .catch(() => { setError('Could not load quizzes (is the backend running?)'); setLoading(false) })
  }, [])

  return (
    <div className="page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h1 className="page-title" style={{ margin: 0 }}>🏠 Home Quiz</h1>
        <button className="btn btn-primary" onClick={() => navigate('/quiz/new')}>+ New Quiz</button>
      </div>

      {loading && <p style={{ color: '#aaa' }}>Loading quizzes…</p>}
      {error && (
        <div className="card" style={{ borderLeft: '4px solid #e21b3c', marginBottom: '1rem' }}>
          <p>{error}</p>
          <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#aaa' }}>
            Start the backend: <code>cd backend && node index.js</code>
          </p>
        </div>
      )}

      {!loading && !error && quizzes.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <p style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>No quizzes yet.</p>
          <button className="btn btn-primary" onClick={() => navigate('/quiz/new')}>Create your first quiz</button>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
        {quizzes.map(quiz => (
          <div key={quiz.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>{quiz.title}</h2>
            {quiz.description && <p style={{ color: '#aaa', fontSize: '0.9rem' }}>{quiz.description}</p>}
            <p style={{ fontSize: '0.8rem', color: '#888' }}>
              {quiz.questionCount ?? '?'} question{quiz.questionCount !== 1 ? 's' : ''}
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>Edit</button>
              <button className="btn btn-primary btn-sm" onClick={() => navigate(`/host/${quiz.id}`)}>Host</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
