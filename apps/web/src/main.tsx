import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { fetchHealth } from './health-client.ts'
import { pickLocale } from './messages.ts'

const rootElement = document.getElementById('root')
if (rootElement === null) throw new Error('#root element missing from index.html')

const locale = pickLocale(navigator.languages)
document.documentElement.lang = locale

createRoot(rootElement).render(
  <StrictMode>
    <App locale={locale} loadHealth={fetchHealth} />
  </StrictMode>,
)
