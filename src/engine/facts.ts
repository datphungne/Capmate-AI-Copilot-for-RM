import type { Fact, FactSource, FactUnit } from './types'

/** Per-case immutable Fact Store (BRD 4.1 layer 4). Writing an existing id replaces it only with an identical value. */
export class FactStore {
  readonly caseId: string
  private readonly map = new Map<string, Fact>()

  constructor(caseId: string) {
    this.caseId = caseId
  }

  /** Register and return a fact. */
  put(
    id: string,
    value: number | string,
    unit: FactUnit,
    label: string,
    source: FactSource,
    formula?: string,
  ): Fact {
    const fact: Fact = formula === undefined ? { id, value, unit, label, source } : { id, value, unit, label, source, formula }
    this.map.set(id, Object.freeze(fact))
    return fact
  }

  get(id: string): Fact | undefined {
    return this.map.get(id)
  }

  has(id: string): boolean {
    return this.map.has(id)
  }

  list(): Fact[] {
    return [...this.map.values()]
  }

  get size(): number {
    return this.map.size
  }

  /** Facts whose id starts with the prefix, e.g. `F-SME0001-P-BIDV-PO-`. */
  byPrefix(prefix: string): Fact[] {
    return this.list().filter((f) => f.id.startsWith(prefix))
  }
}

export function factId(caseId: string, ...parts: (string | number)[]): string {
  return ['F', caseId, ...parts].join('-')
}
