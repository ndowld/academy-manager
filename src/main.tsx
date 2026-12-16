import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* GitHub Pages는 SPA 라우팅을 지원하지 않으므로 HashRouter 사용 (#/students 형태) */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
