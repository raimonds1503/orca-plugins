import { assert, test } from 'orca/testing'
import { formatWake, parseWakeTime, snoozePresets } from './time'

// Wednesday 17 Dec 2026, 16:30 local time.
const NOW = new Date(2026, 11, 17, 16, 30).getTime()

test('presets: 1 hour, 3 hours, tomorrow 09:00, next Monday 09:00', () => {
  const [h1, h3, tomorrow, monday, wednesday] = snoozePresets(NOW)
  assert.equal(h1!.at - NOW, 3_600_000)
  assert.equal(h3!.at - NOW, 3 * 3_600_000)
  assert.equal(tomorrow!.at, new Date(2026, 11, 18, 9, 0).getTime())
  assert.equal(monday!.at, new Date(2026, 11, 21, 9, 0).getTime())
  // NOW is a Wednesday, so next Wednesday is a week on.
  assert.equal(wednesday!.at, new Date(2026, 11, 23, 9, 0).getTime())
  assert.deepEqual(snoozePresets(NOW).map((p) => p.label), ['1 hour', '3 hours', 'Tomorrow 09:00', 'Next Monday 09:00', 'Next Wednesday 09:00'])
})

test('next Monday on a Monday is a week on', () => {
  const monday = new Date(2026, 11, 21, 8, 0).getTime()
  assert.equal(snoozePresets(monday).find((p) => p.id === 'monday')!.at, new Date(2026, 11, 28, 9, 0).getTime())
})

test('parses custom wake times', () => {
  assert.deepEqual(parseWakeTime('2026-12-20 14:05', NOW), { at: new Date(2026, 11, 20, 14, 5).getTime() })
  assert.deepEqual(parseWakeTime('2026-12-20T14:05', NOW), { at: new Date(2026, 11, 20, 14, 5).getTime() })
  assert.deepEqual(parseWakeTime('2026-12-20', NOW), { at: new Date(2026, 11, 20, 9, 0).getTime() })
  assert.deepEqual(parseWakeTime('18:00', NOW), { at: new Date(2026, 11, 17, 18, 0).getTime() })
  assert.deepEqual(parseWakeTime('08:00', NOW), { at: new Date(2026, 11, 18, 8, 0).getTime() })
})

test('refuses unreadable or past wake times', () => {
  assert.ok('error' in parseWakeTime('soon', NOW))
  assert.ok('error' in parseWakeTime('2026-02-30 10:00', NOW))
  assert.ok('error' in parseWakeTime('25:00', NOW))
  assert.ok('error' in parseWakeTime('2026-12-17 10:00', NOW))
})

test('formats wake times relative to today', () => {
  assert.equal(formatWake(new Date(2026, 11, 17, 18, 0).getTime(), NOW), 'Today 18:00')
  assert.equal(formatWake(new Date(2026, 11, 18, 9, 0).getTime(), NOW), 'Tomorrow 09:00')
  assert.equal(formatWake(new Date(2026, 11, 21, 9, 0).getTime(), NOW), 'Mon 09:00')
  assert.equal(formatWake(new Date(2027, 0, 4, 9, 0).getTime(), NOW), '4 Jan 2027 09:00')
})

const labels = (at: Date) => snoozePresets(at.getTime()).map((p) => p.label)

test('Monday or Tuesday: This Wednesday, before Next Monday', () => {
  const monday = new Date(2026, 11, 21, 8, 0)
  assert.deepEqual(labels(monday), ['1 hour', '3 hours', 'Tomorrow 09:00', 'This Wednesday 09:00', 'Next Monday 09:00'])
  const wed = snoozePresets(monday.getTime()).find((p) => p.id === 'wednesday')!
  assert.equal(wed.at, new Date(2026, 11, 23, 9, 0).getTime(), "this week's Wednesday")
  assert.deepEqual(labels(new Date(2026, 11, 22, 8, 0)).slice(3), ['This Wednesday 09:00', 'Next Monday 09:00'])
})

test('Wednesday to Sunday: Next Wednesday, after Next Monday', () => {
  for (const date of [17, 18, 19, 20]) {
    assert.deepEqual(labels(new Date(2026, 11, date, 8, 0)).slice(3), ['Next Monday 09:00', 'Next Wednesday 09:00'], `Dec ${date}`)
  }
})
