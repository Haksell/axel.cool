import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './queens.css'
import Queens from './Queens.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('#root element not found')

createRoot(root).render(
  <StrictMode>
    <Queens />
  </StrictMode>,
)
