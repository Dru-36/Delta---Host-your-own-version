import { HealthPage, Needs, useHealth, useHealthDate, VitalRow } from './HealthPage'

export function HealthMonitorScreen() {
  const date = useHealthDate()
  const view = useHealth(date)
  const m = view.scores?.healthMonitor
  return (
    <HealthPage title="Health Monitor" size="compact" date={date} view={view}>
      {m && (
        <>
          <p className="card border-l-4 border-l-accent serif text-[16px] leading-[1.4] italic">
            {m.measured === 0 ? 'Building your ranges' : m.inRange === m.measured ? `All ${m.measured === 5 ? 'five' : m.measured} within your range last night.` : `${m.inRange} of ${m.measured} in range last night.`}
          </p>
          {m.measured === 0 && <Needs>Ranges come from your own nights, so they need about a week of data. Wear your Fitbit to sleep tonight.</Needs>}
          <section aria-label="Last night">
            <h2 className="sr-only">Last night</h2>
            <ul className="flex flex-col gap-[18px]">{m.vitals.map((v) => <VitalRow key={v.key} v={v} withSource />)}</ul>
          </section>
          <p className="text-[13px] leading-normal text-muted">A range is your usual plus or minus two standard deviations. Outside it is worth noticing, not a diagnosis.</p>
        </>
      )}
    </HealthPage>
  )
}
