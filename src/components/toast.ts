import { useSyncExternalStore } from 'react'

/** How long an Undo stays on screen. */
const UNDO_MS = 7000

export interface Toast {
  id: number
  message: string
  /** Puts things back. The deletion behind it is a soft delete, so this is a restore. */
  undo?: () => Promise<unknown>
  /** Where to go once undone, e.g. back into a discarded workout. */
  undoTo?: string
}

// One toast for the app: a new one replaces the last, and its undo is then gone.
let state: Toast | null = null
let nextId = 1
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: Toast | null) {
  state = next
  clearTimeout(timer)
  if (next) timer = setTimeout(() => state?.id === next.id && set(null), UNDO_MS)
  listeners.forEach((l) => l())
}

/** Says what just happened, with an Undo when `undo` is given. */
export function showToast(message: string, undo?: Toast['undo'], undoTo?: string) {
  set({ id: nextId++, message, undo, undoTo })
}

export function dismissToast() {
  set(null)
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, () => state)
}
