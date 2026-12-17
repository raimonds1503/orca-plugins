// Snooze presets, custom wake-time parsing and wake-time labels, in the local time zone.

const HOUR = 60 * 60 * 1000

export type Preset = { id: string; label: string; at: number }

function atNine(d: Date): number {
  d.setHours(9, 0, 0, 0)
  return d.getTime()
}

/** The next given weekday (0 Sunday … 6 Saturday) after today; on that weekday, the one a week on. */
function nextWeekday(now: number, weekday: number): Date {
  const d = new Date(now)
  d.setDate(d.getDate() + ((weekday - d.getDay() + 7) % 7 || 7))
  return d
}

/**
 * 1 hour, 3 hours, Tomorrow 09:00, then Next Monday 09:00 and the Wednesday preset, in date order.
 * On Monday or Tuesday it is "This Wednesday" (this week's, before Next Monday); any other day
 * "Next Wednesday" (after Next Monday). On a Monday, "Next Monday" is the one a week on.
 */
export function snoozePresets(now: number): Preset[] {
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const day = new Date(now).getDay()
  const thisWeek = day === 1 || day === 2
  const weekdays: Preset[] = [
    { id: 'monday', label: 'Next Monday 09:00', at: atNine(nextWeekday(now, 1)) },
    { id: 'wednesday', label: `${thisWeek ? 'This' : 'Next'} Wednesday 09:00`, at: atNine(nextWeekday(now, 3)) }
  ].sort((a, b) => a.at - b.at)
  return [
    { id: '1h', label: '1 hour', at: now + HOUR },
    { id: '3h', label: '3 hours', at: now + 3 * HOUR },
    { id: 'tomorrow', label: 'Tomorrow 09:00', at: atNine(tomorrow) },
    ...weekdays
  ]
}

/**
 * Reads a custom wake time: `YYYY-MM-DD HH:MM` (or with a `T`), `YYYY-MM-DD` (09:00 that day), or
 * `HH:MM` (the next time the clock shows it). Answers an error when it is unreadable or not in
 * the future.
 */
export function parseWakeTime(text: string, now: number): { at: number } | { error: string } {
  const s = text.trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(s)
  let at: number | null = null
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const [h, mi] = m[4] !== undefined ? [Number(m[4]), Number(m[5])] : [9, 0]
    const date = new Date(y, mo - 1, d, h, mi, 0, 0)
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d || h > 23 || mi > 59) {
      return { error: 'Not a real date or time.' }
    }
    at = date.getTime()
  } else if ((m = /^(\d{1,2}):(\d{2})$/.exec(s))) {
    const [h, mi] = [Number(m[1]), Number(m[2])]
    if (h > 23 || mi > 59) return { error: 'Not a real time.' }
    const date = new Date(now)
    date.setHours(h, mi, 0, 0)
    if (date.getTime() <= now) date.setDate(date.getDate() + 1)
    at = date.getTime()
  } else {
    return { error: 'Use YYYY-MM-DD HH:MM or HH:MM.' }
  }
  if (at <= now) return { error: 'That time has passed.' }
  return { at }
}

const pad = (n: number) => String(n).padStart(2, '0')
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayStart(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "Today 14:30", "Tomorrow 09:00", "Mon 09:00" within a week, else "18 Jan 09:00". */
export function formatWake(at: number, now: number): string {
  const d = new Date(at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const days = Math.round((dayStart(at) - dayStart(now)) / (24 * HOUR))
  if (days <= 0) return `Today ${time}`
  if (days === 1) return `Tomorrow ${time}`
  if (days < 7) return `${WEEKDAYS[d.getDay()]} ${time}`
  const year = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ''
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year} ${time}`
}

/** "Fri 18 Dec": the day a preset lands on, for presets whose label already says the time. */
export function formatDay(at: number): string {
  const d = new Date(at)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}
