import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './zetamac.css'
import Zetamac from './Zetamac.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('#root element not found')

createRoot(root).render(
  <StrictMode>
    <Zetamac />
  </StrictMode>,
)
