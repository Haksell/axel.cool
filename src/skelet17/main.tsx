import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './skelet17.css'
import Skelet17 from './Skelet17.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('#root element not found')

createRoot(root).render(
  <StrictMode>
    <Skelet17 />
  </StrictMode>,
)
