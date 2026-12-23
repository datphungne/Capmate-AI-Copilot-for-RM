import type { CaseAnalysis } from '@/engine'
import { turnaroundPlan } from '@/engine/turnaround'
import { Chip } from './decision-shared'

/** What the three levers do not solve, said plainly, and the steps that cannot wait. */
export function TurnaroundPanel({ analysis }: { analysis: CaseAnalysis }) {
  const plan = turnaroundPlan(analysis)
  if (!plan) return null
  const fact = (id: string | null) => (id ? <Chip fact={analysis.facts.get(id)} id={id} /> : null)
  return (
    <div className="space-y-3 text-sm">
      {plan.gap ? (
        <p className="rounded-lg border border-warning-line bg-warning-soft p-4 font-medium" data-testid="lever-gap">
          {plan.gap.text} {fact(plan.gap.factId)}
        </p>
      ) : null}
      {plan.urgent ? (
        <div className="space-y-2 rounded-lg border border-border-subtle bg-surface-raised p-4">
          <h3 className="text-base font-semibold">{plan.urgent.title}</h3>
          <ol className="list-inside list-decimal space-y-1">
            {plan.urgent.steps.map((s) => (
              <li key={s.text}>
                {s.text} {fact(s.factId)}
              </li>
            ))}
          </ol>
          <p className="text-fg-muted">
            {plan.urgent.note.text} {fact(plan.urgent.note.factId)}
          </p>
        </div>
      ) : null}
    </div>
  )
}
