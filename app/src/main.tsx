import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { NAME } from './name'

const App = () => <h1>{NAME}</h1>

document.title = NAME
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
