import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tango.css'
import Tango from './Tango.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('#root element not found')

createRoot(root).render(
  <StrictMode>
    <Tango />
  </StrictMode>,
)
