import { type ReactNode } from 'react'
import { CloseIcon } from './icons'
import { useSheetMotion } from './useSheetMotion'

/**
 * Bottom sheet over a dimmed backdrop. Drag the top bar down or flick it to close; the
 * backdrop, Escape and the close button do the same.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  if (!open) return null
  return (
    <SheetPanel onClose={onClose} title={title}>
      {children}
    </SheetPanel>
  )
}

function SheetPanel({ onClose, title, children }: { onClose: () => void; title?: string; children: ReactNode }) {
  const { rootRef, panelRef, scrimRef, handleProps, dismiss } = useSheetMotion(onClose)
  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={scrimRef} className="absolute inset-0 bg-[var(--scrim)]" onClick={() => dismiss()} />
      {/* The strip below the panel keeps a gap from opening when it's pulled up. */}
      <div
        ref={panelRef}
        className="sheet-panel relative mx-auto flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-2xl border border-b-0 border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-14px_40px_rgba(0,0,0,0.25)] after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-surface"
      >
        <div {...handleProps} className="shrink-0 cursor-grab select-none active:cursor-grabbing">
          <div className="mx-auto mt-2.5 h-[5px] w-10 rounded-full bg-line" aria-hidden />
          <div className="flex items-center gap-2 pr-1.5 pl-5">
            <h2 className="serif min-w-0 flex-1 py-1 text-[24px] leading-tight">{title}</h2>
            <button className="press grid size-11 shrink-0 place-items-center rounded-xl text-muted active:bg-surface-2" aria-label="Close" onClick={() => dismiss()}>
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

/** A list of full-width actions, for menus inside a Sheet. */
export function ActionList({ actions }: { actions: { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }[] }) {
  return (
    <div className="flex flex-col px-2 pt-1 pb-3">
      {actions.map((a) => (
        <button
          key={a.label}
          disabled={a.disabled}
          onClick={a.onClick}
          className={`press min-h-12 rounded-xl px-3 text-left text-[17px] active:bg-surface-2 disabled:opacity-40 ${a.danger ? 'text-danger' : ''}`}
        >
          {a.label}
        </button>
      ))}
    </div>
  )
}
