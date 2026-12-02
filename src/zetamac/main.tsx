import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './zetamac.css'
import Zetamac from './Zetamac.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Zetamac />
  </StrictMode>,
)
