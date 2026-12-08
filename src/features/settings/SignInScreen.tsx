import { signInWithGoogle } from '../../auth/useAuth'
import { Logo } from '../../components/icons'
import { btn } from '../../components/ui'

const GoogleG = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#4285F4" />
    <path d="M12 22c2.7 0 5-.9 6.6-2.5l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" fill="#34A853" />
    <path d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3.1a10 10 0 0 0 0 9z" fill="#FBBC05" />
    <path d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z" fill="#EA4335" />
  </svg>
)

/** The Facet on a graphite tile, the name, one coach line, and a Google button. */
export function SignInScreen({ error }: { error?: string }) {
  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col items-center px-7 pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),2.5rem)]">
      <div className="flex flex-1 flex-col items-center justify-center gap-9">
        <div className="grid size-[132px] place-items-center rounded-2xl border border-line bg-[#101412]">
          <Logo className="size-[84px] text-accent" />
        </div>
        <div className="text-center">
          <h1 className="serif text-[64px] leading-none tracking-[0.04em] uppercase">Delta</h1>
          <p className="serif mt-3.5 text-[18px] text-fg italic">Better than last time.</p>
        </div>
      </div>
      <div className="flex w-full flex-col gap-3">
        {error && <p className="text-center text-danger">{error}</p>}
        <button
          className={`${btn.secondary} flex min-h-14 w-full items-center justify-center gap-3`}
          disabled={!navigator.onLine}
          onClick={() => void signInWithGoogle()}
        >
          <GoogleG />
          Continue with Google
        </button>
        {!navigator.onLine && <p className="text-center text-[13px] text-muted">First sign-in needs a connection.</p>}
        <p className="text-center text-[13px] text-muted">Your training log, kept on this phone and backed up to your account.</p>
      </div>
    </div>
  )
}
