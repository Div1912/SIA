import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Safe } from './ui/Safe'
import { App } from './App'
import './index.css'
import { NAME } from './name'

document.title = NAME
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Safe><App /></Safe>
  </StrictMode>,
)
