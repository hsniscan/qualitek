import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApiClient } from './api/api-client.ts'
import { createAuthClient } from './api/auth-client.ts'
import { createInvitationsClient } from './api/invitations-client.ts'
import { createPeopleClient } from './api/people-client.ts'
import { createProjectsClient } from './api/projects-client.ts'
import { createRecordsClient } from './api/records-client.ts'
import { createRolesClient } from './api/roles-client.ts'
import { createViewsClient } from './api/views-client.ts'
import { App } from './App.tsx'
import { fetchHealth } from './health-client.ts'
import { startInviteLink } from './invite/invite-link.ts'
import { pickLocale } from './messages.ts'
import { startSession } from './session/use-auth-session.ts'
import './styles.css'
import './shell.css'
import './styles/invite.css'

const rootElement = document.getElementById('root')
if (rootElement === null) throw new Error('#root element missing from index.html')

// First of all: the key of an invitation link leaves the address before any request is made.
startInviteLink()

// Ask who is signed in before React renders: the reserved card paints while /me is in flight.
const api = createApiClient()
const client = createAuthClient(api)
const boot = startSession(client)

const locale = pickLocale(navigator.languages)
document.documentElement.lang = locale

createRoot(rootElement).render(
  <StrictMode>
    <App
      client={client}
      projects={createProjectsClient(api)}
      people={createPeopleClient(api)}
      roles={createRolesClient(api)}
      views={createViewsClient(api)}
      records={createRecordsClient(api)}
      invitations={createInvitationsClient(api)}
      boot={boot}
      initialLocale={locale}
      loadHealth={fetchHealth}
    />
  </StrictMode>,
)
