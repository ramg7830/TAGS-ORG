import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/base.css'
import './styles/stage.css'
import './styles/sections.css'
import './styles/gallery.css'
import './styles/portal.css'
import './styles/directory.css'
import './styles/signups.css'

createRoot(document.getElementById('root')).render(
  <StrictMode><App /></StrictMode>,
)
