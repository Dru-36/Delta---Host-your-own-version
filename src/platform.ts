/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    // Not fatal: data still syncs to the cloud.
  }
}

/** Keeps the screen on while `active`, re-acquiring after the app returns to the foreground. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null
  const acquire = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        lock = await navigator.wakeLock.request('screen')
      }
    } catch {
      // Battery saver or unsupported: carry on without it.
    }
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') void acquire()
  }
  void acquire()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    void lock?.release()
  }
}
