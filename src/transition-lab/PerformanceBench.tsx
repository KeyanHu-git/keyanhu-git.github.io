import type { AggregateReport, FrameSample } from './benchMetrics'
import { phaseLabel } from './benchMetrics'
import styles from './TransitionLab.module.css'

function frameGrade(frame: FrameSample, budgetMs: number) {
  if (frame.intervalMs > budgetMs * 2) return styles.frameBad
  if (frame.intervalMs > budgetMs * 1.25) return styles.frameWarn
  return styles.frameGood
}

function continuityGrade(frame: FrameSample) {
  if ((frame.continuityZ ?? 0) > 8) return styles.frameBad
  if ((frame.continuityZ ?? 0) > 5) return styles.frameWarn
  return styles.continuityQuiet
}

function percent(value: number) {
  return `${(value * 100).toFixed(value < 0.01 ? 1 : 0)}%`
}

export default function PerformanceBench({
  report,
  running,
  completedRuns,
  targetRuns,
  onRun,
  onCancel,
}: {
  report: AggregateReport | null
  running: boolean
  completedRuns: number
  targetRuns: number
  onRun: () => void
  onCancel: () => void
}) {
  const latest = report?.latest ?? null

  return (
    <section className={styles.bench} aria-label="Transition performance benchmark" data-no-advance>
      <header className={styles.benchHeader}>
        <div>
          <span>FRAME PACING BENCH</span>
          <strong>
            {running
              ? `MEASURING ${Math.min(targetRuns, completedRuns + 1)} / ${targetRuns}`
              : report
                ? `${report.runs} RUN MEDIAN`
                : '03 → 04 / RAW RAF'}
          </strong>
        </div>
        <button type="button" onClick={running ? onCancel : onRun}>
          {running ? 'cancel' : 'measure 5×'}
        </button>
      </header>

      {latest ? (
        <>
          <div className={styles.benchMetrics} aria-live="polite">
            <span><small>display</small>{Math.round(report!.estimatedHz)} Hz</span>
            <span><small>median p95</small>{report!.medianP95Ms.toFixed(2)} ms</span>
            <span><small>worst frame</small>{report!.worstFrameMs.toFixed(2)} ms</span>
            <span><small>missed refresh</small>{percent(report!.medianMissedRatio)}</span>
            <span data-verdict={report!.verdict}><small>verdict</small>{report!.verdict}</span>
          </div>

          {latest.invalidReason && (
            <p className={styles.benchInvalid} role="status">{latest.invalidReason}</p>
          )}

          <div
            className={styles.frameStrip}
            role="img"
            aria-label={`Latest run frame pacing. ${latest.overBudgetFrames} frames exceeded the pacing threshold.`}
          >
            {latest.frames.map((frame, index) => (
              <i
                key={`${index}:${frame.phase}`}
                className={frameGrade(frame, latest.refreshBudgetMs)}
                style={{ flexGrow: Math.max(0.5, frame.intervalMs / latest.refreshBudgetMs) }}
                aria-hidden="true"
              />
            ))}
          </div>
          <div className={styles.stripLegend} aria-hidden="true">
            <span>within budget</span><span>over 1.25×</span><span>over 2×</span>
          </div>

          <div className={styles.continuityLabel}>
            <span>particle continuity · diagnostic</span>
            <span>{latest.continuitySpikeCount} robust spikes · max z {latest.maxContinuityZ.toFixed(1)}</span>
          </div>
          <div
            className={`${styles.frameStrip} ${styles.continuityStrip}`}
            role="img"
            aria-label={`Particle continuity proxy. ${latest.continuitySpikeCount} robust motion or material spikes.`}
          >
            {latest.frames.map((frame, index) => (
              <i
                key={`continuity:${index}:${frame.phase}`}
                className={continuityGrade(frame)}
                aria-hidden="true"
              />
            ))}
          </div>

          <div className={styles.phaseTableWrap}>
            <table className={styles.phaseTable}>
              <thead>
                <tr><th>phase</th><th>p95</th><th>max</th><th>missed</th><th>cluster</th></tr>
              </thead>
              <tbody>
                {latest.phases.map((phase) => (
                  <tr key={phase.id} data-worst={phase.id === latest.worstPhase ? 'true' : undefined}>
                    <th>{phase.label}</th>
                    <td>{phase.p95Ms.toFixed(2)} ms</td>
                    <td>{phase.maxMs.toFixed(2)} ms</td>
                    <td>{phase.missedRefreshes}</td>
                    <td>{phase.longestCluster}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <footer className={styles.benchFooter}>
            <span>worst phase · {phaseLabel(report!.worstPhase)}</span>
            <span>long tasks · {report!.longTaskCount}</span>
            <span>react p95 · {latest.reactCommitP95Ms.toFixed(2)} ms</span>
            <span>eye submit max · {latest.eyeSubmitMaxMs.toFixed(2)} ms</span>
            <span>main CPU p95 / max · {latest.mainFrameCpuP95Ms.toFixed(2)} / {latest.mainFrameCpuMaxMs.toFixed(2)} ms</span>
            <span>main sim / submit max · {latest.mainSimulationMaxMs.toFixed(2)} / {latest.mainSubmitMaxMs.toFixed(2)} ms</span>
            <span>transport · {latest.transportPlan}</span>
            <span>continuity peak · {phaseLabel(latest.worstContinuityPhase)}</span>
          </footer>
        </>
      ) : (
        <p className={styles.benchEmpty}>
          Five deterministic replays · phase-local p95 / p99 · missed refreshes · long tasks · React commits
        </p>
      )}
    </section>
  )
}
