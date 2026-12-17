import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

const EMPTY_QUESTION = () => ({
  text: '',
  imageUrl: '',
  videoUrl: '',
  timeLimit: 20,
  options: ['', '', '', ''],
  correctIndex: 0,
})

export default function QuizEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState([EMPTY_QUESTION()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [uploadingIdx, setUploadingIdx] = useState(null)
  // Track saved quiz ID so we can PUT on subsequent saves
  const [savedId, setSavedId] = useState(id || null)

  useEffect(() => {
    if (!isNew) {
      fetch(`/api/quizzes/${id}`)
        .then(r => r.json())
        .then(data => {
          setTitle(data.title || '')
          setDescription(data.description || '')
          if (data.questions && data.questions.length > 0) {
            setQuestions(data.questions.map(q => ({
              text: q.text || '',
              imageUrl: q.imageUrl || '',
              videoUrl: q.videoUrl || '',
              timeLimit: q.timeLimit || 20,
              options: q.options?.map(o => typeof o === 'string' ? o : o.text) || ['', '', '', ''],
              correctIndex: q.correctIndex ?? q.options?.findIndex(o => o.isCorrect) ?? 0,
            })))
          }
        })
        .catch(() => setError('Failed to load quiz'))
    }
  }, [id, isNew])

  const updateQuestion = (idx, field, value) => {
    setQuestions(qs => qs.map((q, i) => i === idx ? { ...q, [field]: value } : q))
  }

  const updateOption = (qIdx, oIdx, value) => {
    setQuestions(qs => qs.map((q, i) => {
      if (i !== qIdx) return q
      const opts = [...q.options]
      opts[oIdx] = value
      return { ...q, options: opts }
    }))
  }

  const addQuestion = () => setQuestions(qs => [...qs, EMPTY_QUESTION()])

  const removeQuestion = (idx) => {
    if (questions.length === 1) return
    setQuestions(qs => qs.filter((_, i) => i !== idx))
  }

  const handleImageUpload = async (qIdx, file) => {
    if (!savedId) {
      setError('Save the quiz title first before uploading images.')
      return
    }
    setUploadingIdx(qIdx)
    const form = new FormData()
    form.append('image', file)
    try {
      const r = await fetch(`/api/quizzes/${savedId}/upload`, { method: 'POST', body: form })
      const data = await r.json()
      updateQuestion(qIdx, 'imageUrl', data.url)
    } catch {
      setError('Image upload failed')
    } finally {
      setUploadingIdx(null)
    }
  }

  const handleSave = async () => {
    if (!title.trim()) { setError('Quiz title is required'); return }
    setSaving(true)
    setError(null)
    try {
      let quizId = savedId
      if (isNew && !savedId) {
        const r = await fetch('/api/quizzes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, description }),
        })
        const data = await r.json()
        quizId = data.id
        setSavedId(quizId)
      } else {
        await fetch(`/api/quizzes/${quizId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, description }),
        })
      }

      // Save questions sequentially (backend may not support bulk)
      for (const q of questions) {
        await fetch(`/api/quizzes/${quizId}/questions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: q.text,
            imageUrl: q.imageUrl,
            videoUrl: q.videoUrl,
            timeLimit: q.timeLimit,
            options: q.options.map((text, i) => ({ text, isCorrect: i === q.correctIndex })),
          }),
        })
      }

      navigate('/')
    } catch (e) {
      setError('Save failed: ' + e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h1 className="page-title" style={{ margin: 0 }}>{isNew ? 'New Quiz' : 'Edit Quiz'}</h1>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-secondary" onClick={() => navigate('/')}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save Quiz'}
          </button>
        </div>
      </div>

      {error && (
        <div className="card" style={{ borderLeft: '4px solid #e21b3c', marginBottom: '1rem' }}>
          <p>{error}</p>
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="form-group">
          <label>Quiz Title *</label>
          <input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Enter quiz title" />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Description</label>
          <input className="input" value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional description" />
        </div>
      </div>

      <h2 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '1rem' }}>Questions ({questions.length})</h2>

      {questions.map((q, qIdx) => (
        <div key={qIdx} className="card" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.8rem' }}>
            <span style={{ fontWeight: 700, fontSize: '1rem' }}>Question {qIdx + 1}</span>
            <button className="btn btn-danger btn-sm" onClick={() => removeQuestion(qIdx)} disabled={questions.length === 1}>
              Remove
            </button>
          </div>

          <div className="form-group">
            <label>Question Text</label>
            <input className="input" value={q.text} onChange={e => updateQuestion(qIdx, 'text', e.target.value)}
              placeholder="Enter question text" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
            <div>
              <label>Image</label>
              <input type="file" accept="image/*" style={{ color: '#fff' }}
                onChange={e => e.target.files[0] && handleImageUpload(qIdx, e.target.files[0])} />
              {uploadingIdx === qIdx && <p style={{ fontSize: '0.8rem', color: '#aaa' }}>Uploading…</p>}
              {q.imageUrl && (
                <img src={q.imageUrl} alt="preview"
                  style={{ marginTop: '0.5rem', maxHeight: '100px', borderRadius: '6px', objectFit: 'cover' }} />
              )}
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Video URL</label>
              <input className="input" value={q.videoUrl} onChange={e => updateQuestion(qIdx, 'videoUrl', e.target.value)}
                placeholder="https://youtube.com/..." />
            </div>
          </div>

          <div className="form-group">
            <label>Time Limit (seconds)</label>
            <input className="input" type="number" min={10} max={60} value={q.timeLimit}
              onChange={e => updateQuestion(qIdx, 'timeLimit', Number(e.target.value))}
              style={{ width: '120px' }} />
          </div>

          <div>
            <label style={{ marginBottom: '0.5rem' }}>Answer Options (select correct one)</label>
            {q.options.map((opt, oIdx) => {
              const colours = ['#e21b3c', '#1368ce', '#d89e00', '#26890c']
              const icons = ['▲', '◆', '●', '■']
              return (
                <div key={oIdx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <input
                    type="radio"
                    name={`correct-${qIdx}`}
                    checked={q.correctIndex === oIdx}
                    onChange={() => updateQuestion(qIdx, 'correctIndex', oIdx)}
                    style={{ accentColor: colours[oIdx], width: '18px', height: '18px' }}
                  />
                  <span style={{
                    background: colours[oIdx], borderRadius: '6px', padding: '0.3rem 0.6rem',
                    fontWeight: 700, fontSize: '0.9rem', minWidth: '36px', textAlign: 'center'
                  }}>{icons[oIdx]}</span>
                  <input className="input" value={opt}
                    onChange={e => updateOption(qIdx, oIdx, e.target.value)}
                    placeholder={`Option ${oIdx + 1}${q.correctIndex === oIdx ? ' (correct)' : ''}`}
                    style={{ flex: 1 }}
                  />
                </div>
              )
            })}
          </div>
        </div>
      ))}

      <button className="btn btn-secondary" onClick={addQuestion} style={{ width: '100%', padding: '0.8rem' }}>
        + Add Question
      </button>
    </div>
  )
}
