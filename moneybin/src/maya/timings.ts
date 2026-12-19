/**
 * Per-stage timings for one Maya turn (shown in the dev debug panel and logged in dev builds).
 * stt_ms: mic on -> final transcript · router_ms: local intent routing · backend_ms: request round trip
 * (includes cold start) · tool_ms / llm_ms: reported by the server · tts_ms: speaking the reply.
 */
export type Stage =
  | 'stt_ms'
  | 'router_ms'
  | 'backend_ms'
  | 'tool_ms'
  | 'llm_ms'
  | 'tts_ms';
export type Timings = Partial<Record<Stage, number>>;

export class StageTimer {
  private starts: Partial<Record<Stage, number>> = {};
  readonly values: Timings = {};
  constructor(private now: () => number = () => Date.now()) {}

  start(stage: Stage): void {
    this.starts[stage] = this.now();
  }

  end(stage: Stage): number | undefined {
    const s = this.starts[stage];
    if (s === undefined) {
      return undefined;
    }
    const v = Math.max(0, Math.round(this.now() - s));
    this.values[stage] = v;
    delete this.starts[stage];
    return v;
  }

  set(stage: Stage, v: number | undefined): void {
    if (typeof v === 'number') {
      this.values[stage] = Math.round(v);
    }
  }
}

export function formatTimings(t: Timings): string {
  const order: Stage[] = [
    'stt_ms',
    'router_ms',
    'backend_ms',
    'tool_ms',
    'llm_ms',
    'tts_ms',
  ];
  return order
    .filter(k => t[k] !== undefined)
    .map(k => `${k}=${t[k]}`)
    .join(' ');
}
