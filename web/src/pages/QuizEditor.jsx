import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

const EMPTY_QUESTION = () => ({
  text: '',
  imageUrl: '',
  videoUrl: '',
  musicUrl: '',
  musicStartTime: 0,
  progressiveReveal: false,
  timeLimit: 20,
  options: ['', '', '', ''],
  correctIndex: 0,
})

const COLOURS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c']
const ICONS = ['▲', '◆', '●', '■']

const GRADIENTS = [
  'linear-gradient(135deg,#e21b3c,#864cbf)',
  'linear-gradient(135deg,#1368ce,#0066ff)',
  'linear-gradient(135deg,#d89e00,#e21b3c)',
  'linear-gradient(135deg,#26890c,#1368ce)',
  'linear-gradient(135deg,#864cbf,#1368ce)',
]

// left%, top%, size-px, delay-s, duration-s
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

export default function QuizEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState([EMPTY_QUESTION()])
  const [activeIdx, setActiveIdx] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [uploadingIdx, setUploadingIdx] = useState(null)
  // Track saved quiz ID so we can PUT on subsequent saves
  const [savedId, setSavedId] = useState(id || null)
  const fileInputRef = useRef(null)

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
              musicUrl: q.musicUrl || '',
              musicStartTime: q.musicStartTime ?? 0,
              progressiveReveal: !!(q.progressiveReveal),
              musicStartTime: q.musicStartTime ?? 0,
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

  const addQuestion = () => {
    const newIdx = questions.length
    setQuestions(qs => [...qs, EMPTY_QUESTION()])
    setActiveIdx(newIdx)
  }

  const dragItem = useRef(null)
  const dragOver = useRef(null)

  const handleDragStart = (idx) => { dragItem.current = idx }
  const handleDragEnter = (idx) => { dragOver.current = idx }
  const handleDragEnd   = () => {
    const from = dragItem.current
    const to   = dragOver.current
    if (from == null || to == null || from === to) { dragItem.current = dragOver.current = null; return }
    setQuestions(qs => {
      const updated = [...qs]
      const [moved] = updated.splice(from, 1)
      updated.splice(to, 0, moved)
      return updated
    })
    setActiveIdx(to)
    dragItem.current = dragOver.current = null
  }

  const cloneQuestion = (idx) => {
    const src = questions[idx]
    const cloned = {
      text: src.text,
      imageUrl: src.imageUrl,
      videoUrl: src.videoUrl,
      musicUrl: src.musicUrl,
      musicStartTime: src.musicStartTime ?? 0,
      progressiveReveal: !!(src.progressiveReveal),
      timeLimit: src.timeLimit,
      options: [...src.options],
      correctIndex: src.correctIndex,
    }
    const newIdx = idx + 1
    setQuestions(qs => {
      const updated = [...qs]
      updated.splice(newIdx, 0, cloned)
      return updated
    })
    setActiveIdx(newIdx)
  }

  const deleteQuestion = (idx) => {
    if (!window.confirm(`Delete question ${idx + 1}? This cannot be undone.`)) return
    setQuestions(qs => {
      const updated = qs.filter((_, i) => i !== idx)
      // Keep at least one question
      if (updated.length === 0) return [EMPTY_QUESTION()]
      return updated
    })
    setActiveIdx(prev => Math.min(prev, Math.max(0, idx - 1)))
  }

  const handleMediaUpload = async (file) => {
    if (!savedId) {
      setError('Save the quiz title first before uploading media.')
      return
    }
    setUploadingIdx(activeIdx)
    const form = new FormData()
    form.append('media', file)
    try {
      const r = await fetch(`/api/quizzes/${savedId}/upload`, { method: 'POST', body: form })
      if (!r.ok) {
        const msg = r.status === 413 ? 'File too large (max 100 MB)' : `Upload error ${r.status}`
        setError(msg)
        return
      }
      const data = await r.json()
      const isVideo = file.type.startsWith('video/')
      if (isVideo) {
        updateQuestion(activeIdx, 'videoUrl', data.url)
        updateQuestion(activeIdx, 'imageUrl', '')  // clear image if replacing with video
      } else {
        updateQuestion(activeIdx, 'imageUrl', data.url)
        updateQuestion(activeIdx, 'videoUrl', '')  // clear video if replacing with image
      }
    } catch {
      setError('Upload failed — is the backend running?')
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

      // Save questions — delete existing ones first on edit to avoid duplicates,
      // then re-create all from current state
      if (!isNew && savedId) {
        const existing = await fetch(`/api/quizzes/${quizId}`).then(r => r.json())
        await Promise.all(
          (existing.questions || []).map(eq =>
            fetch(`/api/questions/${eq.id}`, { method: 'DELETE' })
          )
        )
      }

      for (const q of questions) {
        await fetch(`/api/quizzes/${quizId}/questions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: q.text,
            imageUrl: q.imageUrl,
            videoUrl: q.videoUrl,
            musicUrl: q.musicUrl,
            musicStartTime: q.musicStartTime ?? 0,
            progressiveReveal: !!(q.progressiveReveal),
            progressiveReveal: !!(q.progressiveReveal),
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

  const q = questions[activeIdx] ?? questions[0]

  return (
    <div className="kq-editor">
      {/* Floating bubbles — reduced-motion safe via CSS */}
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

      {/* Left sidebar */}
      <aside className="kq-sidebar">
        <div className="kq-sidebar-list">
          {questions.map((qItem, i) => (
            <button
              key={i}
              className={`kq-sidebar-item${i === activeIdx ? ' kq-sidebar-item--active' : ''}`}
              onClick={() => setActiveIdx(i)}
              draggable
              onDragStart={() => handleDragStart(i)}
              onDragEnter={() => handleDragEnter(i)}
              onDragEnd={handleDragEnd}
              onDragOver={e => e.preventDefault()}
            >
              <div
                className="kq-sidebar-thumb"
                style={{ background: qItem.imageUrl ? undefined : GRADIENTS[i % GRADIENTS.length] }}
              >
                {qItem.imageUrl
                  ? <img src={qItem.imageUrl} alt="" className="kq-sidebar-thumb-img" />
                  : <span className="kq-sidebar-qnum">{i + 1}</span>
                }
              </div>
              <div className="kq-sidebar-meta">
                <span className="kq-sidebar-title">
                  {qItem.text.trim() || `Question ${i + 1}`}
                </span>
                <span className="kq-sidebar-timer">⏱ {qItem.timeLimit}s</span>
                <div className="kq-sidebar-dots">
                  {COLOURS.map((c, ci) => (
                    <span key={ci} className="kq-sidebar-dot" style={{ background: c }} />
                  ))}
                </div>
              </div>
              <button
                className="kq-sidebar-clone-btn"
                onClick={e => { e.stopPropagation(); cloneQuestion(i) }}
                title="Clone question"
                aria-label="Clone question"
              >
                ⧉
              </button>
              <button
                className="kq-sidebar-delete-btn"
                onClick={e => { e.stopPropagation(); deleteQuestion(i) }}
                title="Delete question"
                aria-label="Delete question"
              >
                🗑
              </button>
            </button>
          ))}
        </div>
        <div className="kq-sidebar-footer">
          <button className="kq-add-btn" onClick={addQuestion}>+ Add</button>
        </div>
      </aside>

      {/* Main panel */}
      <div className="kq-main">
        {/* Top bar — Kahoot header style */}
        <div className="kq-topbar">
          <input
            className="kq-title-input"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Enter quiz title…"
            aria-label="Quiz title"
          />
          <div className="kq-topbar-actions">
            <button className="kq-btn kq-btn--cancel" onClick={() => navigate('/')}>Cancel</button>
            <button className="kq-btn kq-btn--save" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Quiz'}
            </button>
          </div>
        </div>

        {error && (
          <div className="kq-error" role="alert">{error}</div>
        )}

        {/* Question text — white card, centered, large bold */}
        <div className="kq-question-card">
          <input
            className="kq-question-input"
            value={q.text}
            onChange={e => updateQuestion(activeIdx, 'text', e.target.value)}
            placeholder="Click to add a question…"
            aria-label="Question text"
          />
          <div className="kq-timer-row">
            <span className="kq-timer-label">⏱ Timer:</span>
            <select
              className="kq-timer-select"
              value={q.timeLimit}
              onChange={e => updateQuestion(activeIdx, 'timeLimit', Number(e.target.value))}
              aria-label="Time limit"
            >
              {[5, 10, 20, 30, 45, 60].map(t => (
                <option key={t} value={t}>{t}s</option>
              ))}
            </select>
          </div>
        </div>

        {/* Circular image / media upload zone */}
        <div className="kq-media-zone">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/mp4,video/webm,video/quicktime"
            style={{ display: 'none' }}
            onChange={e => e.target.files[0] && handleMediaUpload(e.target.files[0])}
          />
          <div
            className={`kq-circle-upload${q.imageUrl ? ' kq-circle-upload--filled' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label="Upload image or video"
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && fileInputRef.current?.click()}
          >
            {uploadingIdx === activeIdx ? (
              <span className="kq-upload-hint">Uploading…</span>
            ) : q.videoUrl ? (
              <video src={q.videoUrl} className="kq-circle-img" muted playsInline style={{ objectFit: 'cover' }} />
            ) : q.imageUrl ? (
              <img src={q.imageUrl} alt="question media" className="kq-circle-img" />
            ) : (
              <div className="kq-upload-placeholder">
                <span className="kq-upload-icon" aria-hidden="true">📷</span>
                <span className="kq-upload-hint">Upload image or video</span>
              </div>
            )}
          </div>

          {/* Floating control bar below the circle */}
          <div className="kq-media-controls">
            <button className="kq-media-btn" title="Use as background">★ Use as background</button>
            <button className="kq-media-btn kq-media-btn--icon" title="Crop" aria-label="Crop image">✂</button>
            <button className="kq-media-btn kq-media-btn--icon" title="Info" aria-label="Media info">ℹ</button>
            <button
              className="kq-media-btn kq-media-btn--icon kq-media-btn--danger"
              title="Remove image"
              aria-label="Remove image"
              onClick={() => { updateQuestion(activeIdx, 'imageUrl', ''); updateQuestion(activeIdx, 'videoUrl', ''); updateQuestion(activeIdx, 'musicUrl', '') }}
            >
              ✕
            </button>
          </div>

          {/* Music overlay — only shown when a video is attached */}
          {q.videoUrl && (
            <div style={{ marginTop: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                type="file"
                accept="audio/*"
                style={{ display: 'none' }}
                id={`music-upload-${activeIdx}`}
                onChange={async e => {
                  const file = e.target.files[0]
                  if (!file || !savedId) return
                  const form = new FormData()
                  form.append('media', file)
                  try {
                    const r = await fetch(`/api/quizzes/${savedId}/upload`, { method: 'POST', body: form })
                    if (r.ok) {
                      const data = await r.json()
                      updateQuestion(activeIdx, 'musicUrl', data.url)
                    }
                  } catch { /* ignore */ }
                  e.target.value = ''
                }}
              />
              {q.musicUrl ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(134,76,191,0.2)', borderRadius: '20px', padding: '0.25rem 0.75rem', fontSize: '0.82rem' }}>
                  <span>🎵 Music track</span>
                  <span style={{ opacity: 0.6 }}>·</span>
                  <span style={{ opacity: 0.7 }}>start at</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={q.musicStartTime ?? 0}
                    onChange={e => updateQuestion(activeIdx, 'musicStartTime', Math.max(0, parseInt(e.target.value) || 0))}
                    style={{
                      width: '52px',
                      background: 'rgba(255,255,255,0.1)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      borderRadius: '6px',
                      color: '#fff',
                      fontSize: '0.82rem',
                      padding: '0.1rem 0.3rem',
                      textAlign: 'center',
                    }}
                  />
                  <span style={{ opacity: 0.7 }}>s</span>
                  <button
                    onClick={() => { updateQuestion(activeIdx, 'musicUrl', ''); updateQuestion(activeIdx, 'musicStartTime', 0) }}
                    style={{ background: 'none', border: 'none', color: '#e21b3c', cursor: 'pointer', fontSize: '0.9rem', lineHeight: 1 }}
                    title="Remove music"
                  >✕</button>
                </div>
              ) : (
                <label htmlFor={`music-upload-${activeIdx}`} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', background: 'rgba(255,255,255,0.1)', borderRadius: '20px', padding: '0.25rem 0.9rem', fontSize: '0.82rem', cursor: 'pointer', border: '1px dashed rgba(255,255,255,0.3)' }}>
                  🎵 Add music (mutes video)
                </label>
              )}
            </div>
          )}

          {/* Progressive reveal toggle -- only for image questions */}
          {(q.imageUrl || q.videoUrl) && !q.videoUrl && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.6rem', cursor: 'pointer', fontSize: '0.82rem', color: q.progressiveReveal ? '#1368ce' : '#888' }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center',
                width: '36px', height: '20px', borderRadius: '10px',
                background: q.progressiveReveal ? '#1368ce' : 'rgba(255,255,255,0.15)',
                transition: 'background 0.2s', position: 'relative', flexShrink: 0,
              }}>
                <span style={{
                  width: '14px', height: '14px', borderRadius: '50%', background: '#fff',
                  position: 'absolute', left: q.progressiveReveal ? '19px' : '3px',
                  transition: 'left 0.2s',
                }} />
              </span>
              <input type="checkbox" checked={!!(q.progressiveReveal)} onChange={e => updateQuestion(activeIdx, 'progressiveReveal', e.target.checked)} style={{ display: 'none' }} />
              🔍 Reveal image gradually during question
            </label>
          )}
        </div>

        {/* 2×2 answer button grid */}
        <div className="kq-answers-grid">
          {q.options.map((opt, oIdx) => (
            <div
              key={oIdx}
              className="kq-answer-btn"
              style={{ background: COLOURS[oIdx] }}
            >
              <span className="kq-answer-icon" aria-hidden="true">{ICONS[oIdx]}</span>
              <input
                className="kq-answer-input"
                value={opt}
                onChange={e => updateOption(activeIdx, oIdx, e.target.value)}
                placeholder="Add answer…"
                aria-label={`Answer option ${oIdx + 1}`}
              />
              {/* Correct-answer selector: green circle with ✓ when active */}
              <button
                className={`kq-correct-btn${q.correctIndex === oIdx ? ' kq-correct-btn--active' : ''}`}
                onClick={() => updateQuestion(activeIdx, 'correctIndex', oIdx)}
                aria-label={q.correctIndex === oIdx ? 'Correct answer (click to change)' : 'Set as correct answer'}
                aria-pressed={q.correctIndex === oIdx}
              >
                {q.correctIndex === oIdx ? '✓' : ''}
              </button>
            </div>
          ))}
        </div>

        {/* "+ Add more answers" — visual only; 4-option limit matches game logic */}
        <button className="kq-add-more-btn" title="Max 4 answers supported" disabled>
          + Add more answers
        </button>
      </div>
    </div>
  )
}
