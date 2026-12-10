/** Minutes in a day. */
export const DAY = 1440

/**
 * A day's modeled line empties during a gap (no arrivals recorded) and takes about this long to build back up,
 * so its waits are left out until then too.
 */
export const WAIT_RECOVERY_MIN = 60

export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
/** Weekday keys used in the URL hash, Monday first. */
export const WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
export const WD_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]
/** The early/late choices, in minutes. */
export const BUFS = [0, 15, 30, 45]
