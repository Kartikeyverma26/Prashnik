import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
import './styles/theme.css'
import './styles/brand.css'

import './styles/polish.css'
import './features/workspace/workspace-buttons.css'

import './features/landing/dark.css'
import './features/workspace/dashboard.css'
