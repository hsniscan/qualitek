// Timings for decision 0009, readable in the browser with
// performance.getEntriesByName('qk:auth') or performance.getEntriesByType('mark').
export const PERF = {
  authSubmit: 'qk:auth:submit',
  authDone: 'qk:auth:done',
  authMeasure: 'qk:auth',
  appReady: 'qk:app:ready',
  projectsLoaded: 'qk:projects:loaded',
  accountLoaded: 'qk:account:loaded',
  projectLoaded: 'qk:project:loaded',
  peopleLoaded: 'qk:people:loaded',
  rolesLoaded: 'qk:roles:loaded',
  tableLoaded: 'qk:table:loaded',
  formSubmit: 'qk:form:submit',
  formDone: 'qk:form:done',
  formMeasure: 'qk:form',
} as const

function mark(name: string): void {
  if (typeof performance.mark === 'function') performance.mark(name)
}

/** Click on submit. */
export function markAuthSubmit(): void {
  mark(PERF.authSubmit)
}

/** Result on screen (success or error); measures click to result as "qk:auth". */
export function markAuthDone(): void {
  mark(PERF.authDone)
  if (typeof performance.measure === 'function') {
    performance.measure(PERF.authMeasure, PERF.authSubmit, PERF.authDone)
  }
}

/** First meaningful render: the session is known and a real page is on screen. */
export function markAppReady(): void {
  if (performance.getEntriesByName(PERF.appReady).length === 0) mark(PERF.appReady)
}

/** The account and project list is on screen (after a load or on coming back home). */
export function markProjectsLoaded(): void {
  mark(PERF.projectsLoaded)
}

/** The page of a company account is on screen with its projects; its people come after. */
export function markAccountLoaded(): void {
  mark(PERF.accountLoaded)
}

/** A project page is on screen with its data. */
export function markProjectLoaded(): void {
  mark(PERF.projectLoaded)
}

/** The people of a project or a company account are on screen. */
export function markPeopleLoaded(): void {
  mark(PERF.peopleLoaded)
}

/** The roles of a project are on screen. */
export function markRolesLoaded(): void {
  mark(PERF.rolesLoaded)
}

/** The first rows of a table are there; they are on screen one drawing later. */
export function markTableLoaded(): void {
  mark(PERF.tableLoaded)
}

/** Click on submit in the company account and project forms. */
export function markFormSubmit(): void {
  mark(PERF.formSubmit)
}

/** Result on screen; measures click to result as "qk:form". */
export function markFormDone(): void {
  mark(PERF.formDone)
  if (typeof performance.measure === 'function') {
    performance.measure(PERF.formMeasure, PERF.formSubmit, PERF.formDone)
  }
}
