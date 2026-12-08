import { useLayoutEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router'
import { BottomNav } from './BottomNav'
import { ResumeBar } from './ResumeBar'
import { UndoToast } from './UndoToast'

export function AppShell() {
  const chrome = useRef<HTMLDivElement>(null)
  const [pad, setPad] = useState(72)

  useLayoutEffect(() => {
    const el = chrome.current
    if (!el) return
    const apply = () => setPad(el.offsetHeight)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="relative mx-auto h-full max-w-[480px]">
      <main
        className="h-full overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),1.25rem)]"
        style={{ paddingBottom: pad + 28 }}
      >
        <Outlet />
      </main>
      <div ref={chrome} className="vt-chrome absolute inset-x-0 bottom-0">
        <UndoToast />
        <ResumeBar />
        <BottomNav />
      </div>
    </div>
  )
}
