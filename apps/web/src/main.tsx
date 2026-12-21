import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApiClient } from './api/api-client.ts'
import { createAuthClient } from './api/auth-client.ts'
import { App } from './App.tsx'
import { fetchHealth } from './health-client.ts'
import { pickLocale } from './messages.ts'
import { startSession } from './session/use-auth-session.ts'
import './styles.css'

const rootElement = document.getElementById('root')
if (rootElement === null) throw new Error('#root element missing from index.html')

// Ask who is signed in before React renders: the reserved card paints while /me is in flight.
const client = createAuthClient(createApiClient())
const boot = startSession(client)

const locale = pickLocale(navigator.languages)
document.documentElement.lang = locale

createRoot(rootElement).render(
  <StrictMode>
    <App client={client} boot={boot} initialLocale={locale} loadHealth={fetchHealth} />
  </StrictMode>,
)
