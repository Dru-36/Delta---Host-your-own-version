/** A live session's clock stays real. This only remembers which past day it should land on once finished. */
const key = (sessionId: string) => `protocol:log-on:${sessionId}`

export function rememberLogDate(sessionId: string, date: string) {
  sessionStorage.setItem(key(sessionId), date)
}

export function peekLogDate(sessionId: string): string | null {
  return sessionStorage.getItem(key(sessionId))
}

export function clearLogDate(sessionId: string) {
  sessionStorage.removeItem(key(sessionId))
}
