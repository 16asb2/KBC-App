// The shapes of a KBC calendar entry and its roster.
//
// They live here rather than in services/calendar.ts because the Worker
// (worker/src/) imports the calendar domain modules too, to enforce on the
// server the same rules the app shows: these files must not reach for the
// browser, Firebase or Vite. That is also why the calendar domain modules
// import each other by relative path with a `.ts` extension — Node runs the
// Worker's tests on them with type stripping and no bundler, and has no `@/`.

export type CalendarParticipant = {
  uid: string
  name: string
  role: string // 'supervisor' | 'admin' | 'member'
}

export type CalendarEvent = {
  id: string
  summary?: string
  description?: string
  start: { dateTime?: string; date?: string; timeZone?: string }
  end: { dateTime?: string; date?: string; timeZone?: string }
  colorId?: string
  extendedProperties?: {
    private?: Record<string, string>
    shared?: Record<string, string>
  }
}
