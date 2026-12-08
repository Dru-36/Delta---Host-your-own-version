import { useNavigate } from 'react-router'
import { dismissToast, showToast, useToast } from '../components/toast'

/** What just happened, floating above the tab bar, with Undo for a few seconds. */
export function UndoToast() {
  const toast = useToast()
  const navigate = useNavigate()

  const undo = async () => {
    if (!toast?.undo) return
    dismissToast()
    try {
      await toast.undo()
      if (toast.undoTo) navigate(toast.undoTo)
    } catch {
      showToast('Couldn’t undo that.')
    }
  }

  // The live region stays mounted so screen readers announce each new message.
  return (
    <div role="status" aria-live="polite" className="px-5 empty:hidden">
      {toast && (
        <div className="mb-3 flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface pr-1.5 pl-5 shadow-[0_10px_30px_-14px_rgba(0,0,0,0.35)]">
          <span className="min-w-0 flex-1 truncate text-[15px]">{toast.message}</span>
          {toast.undo && (
            <button className="press min-h-11 shrink-0 rounded-xl px-3.5 text-[15px] font-bold text-accent" onClick={() => void undo()}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
