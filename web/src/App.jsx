import { BrowserRouter, Routes, Route } from 'react-router-dom'
import HomePage from './pages/HomePage'
import QuizEditor from './pages/QuizEditor'
import HostGame from './pages/HostGame'
import JoinPage from './pages/JoinPage'
import PlayerGame from './pages/PlayerGame'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/quiz/new" element={<QuizEditor />} />
        <Route path="/quiz/:id/edit" element={<QuizEditor />} />
        <Route path="/host/:quizId" element={<HostGame />} />
        <Route path="/play" element={<JoinPage />} />
        <Route path="/play/game" element={<PlayerGame />} />
      </Routes>
    </BrowserRouter>
  )
}
