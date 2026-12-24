import { useRef, useState } from 'react';
import { CHANNELS, CHANNEL_SHORT, type Alert, type Channel, type Phase } from '../../shared/types';
import { PHASE_LABEL, RULE_LABEL, type ChannelWeek } from '../../shared/engine';
import { fmtDate } from '../state';

const ELEVATED = 45;
const y = (v: number) => 96 - v * 0.92;

function pathFor(values: number[]) {
  return values.map((v, i) => `${i ? 'L' : 'M'}${i * 10},${y(v).toFixed(1)}`).join(' ');
}

interface Props {
  series: ChannelWeek[];
  phases: Phase[];
  alerts: Alert[];
  focus: Channel | null;
  onFocus: (c: Channel | null) => void;
}

/** The "8-lead" trace: composite on top over phase bands, one lead per channel below, shared week axis. */
export function Ekg({ series, phases, alerts, focus, onFocus }: Props) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = series.length;
  const W = (n - 1) * 10;
  const xPct = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const idx = hover ?? n - 1;
  const cur = series[idx];

  const onMove = (ev: React.PointerEvent) => {
    const r = plotRef.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    setHover(Math.round(f * (n - 1)));
  };

  // phase bands: contiguous runs of the same phase
  const bands: { from: number; to: number; p: Phase }[] = [];
  phases.forEach((p, i) => {
    const last = bands[bands.length - 1];
    if (last && last.p === p) last.to = i; else bands.push({ from: i, to: i, p });
  });

  const alertsByWeek = new Map<number, Alert[]>();
  for (const a of alerts) {
    const i = series.findIndex((s) => a.raised_at.slice(0, 10) >= s.week && a.raised_at.slice(0, 10) < (series[series.indexOf(s) + 1]?.week ?? '9999'));
    if (i >= 0) alertsByWeek.set(i, [...(alertsByWeek.get(i) ?? []), a]);
  }

  const months: { i: number; label: string }[] = [];
  series.forEach((s, i) => {
    const m = new Date(s.week).getUTCMonth();
    const prev = months[months.length - 1];
    if ((i === 0 || m !== new Date(series[i - 1].week).getUTCMonth()) && (!prev || i - prev.i >= 3)) months.push({ i, label: new Date(s.week).toLocaleDateString('en-GB', { month: 'short' }) });
  });

  const topChannels = [...CHANNELS].sort((a, b) => cur.scores[b] - cur.scores[a]).filter((c) => cur.scores[c] >= 20).slice(0, 3);

  return (
    <div className="ekg" onPointerLeave={() => setHover(null)}>
      <div className="ekg-readout" aria-live="polite">
        <span className="ekg-week">{hover === null ? 'This week' : `Week of ${fmtDate(cur.week)}`}</span>
        <span className={`phase-text ph-${phases[idx]}`}>{PHASE_LABEL[phases[idx]]}</span>
        <span className="ekg-load"><strong>{cur.composite}</strong> signal load</span>
        {topChannels.length > 0 && <span className="ekg-top">Driven by {topChannels.map((c) => CHANNEL_SHORT[c].toLowerCase()).join(', ')}</span>}
      </div>

      <div className="ekg-grid">
        <div className="ekg-label ekg-label-main">Composite</div>
        <div className="ekg-plot ekg-plot-main paper" ref={plotRef} onPointerMove={onMove} onPointerDown={onMove}>
          <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" aria-hidden="true">
            {bands.map((b, i) => (
              <rect key={i} className={`band ph-${b.p}`} x={Math.max(0, b.from * 10 - 5)} width={Math.min(W, b.to * 10 + 5) - Math.max(0, b.from * 10 - 5)} y={0} height={100} />
            ))}
            <line className="threshold" x1={0} x2={W} y1={y(ELEVATED)} y2={y(ELEVATED)} />
            <path className="trace-main" d={pathFor(series.map((s) => s.composite))} />
          </svg>
          {[...alertsByWeek.entries()].map(([i, as]) => (
            <span key={i} className={`alert-pin ${as.some((a) => a.rule === 'red') ? 'pin-red' : ''}`} style={{ left: `${xPct(i)}%` }}
              title={as.map((a) => `${RULE_LABEL[a.rule]}: ${a.title}`).join('\n')} />
          ))}
          <span className="cursor" style={{ left: `${xPct(idx)}%` }} />
          <span className="dot" style={{ left: `${xPct(idx)}%`, top: `${y(cur.composite)}%` }} />
        </div>
        <div className="ekg-val ekg-val-main">{cur.composite}</div>

        {CHANNELS.map((ch) => {
          const vals = series.map((s) => s.scores[ch]);
          const v = cur.scores[ch];
          return (
            <div className={`ekg-row ${focus === ch ? 'is-focus' : ''} ${focus && focus !== ch ? 'is-dim' : ''}`} key={ch}>
              <button className="ekg-label" onClick={() => onFocus(focus === ch ? null : ch)} aria-pressed={focus === ch}
                title={`Show ${CHANNEL_SHORT[ch].toLowerCase()} signals only`}>
                {CHANNEL_SHORT[ch]}{cur.recurrent[ch] && <span className="recurrent" title="Signals in 3 or more of the last 6 weeks"> ↻</span>}
              </button>
              <div className="ekg-plot paper-lead" onPointerMove={onMove} onPointerDown={onMove}>
                <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" aria-hidden="true">
                  <defs><clipPath id={`hi-${ch}`}><rect x={0} y={0} width={W} height={y(ELEVATED)} /></clipPath></defs>
                  <path className="lead-area" d={`${pathFor(vals)} L${W},100 L0,100 Z`} />
                  <path className="lead-line" d={pathFor(vals)} />
                  <path className="lead-hot" d={pathFor(vals)} clipPath={`url(#hi-${ch})`} />
                </svg>
                <span className="cursor" style={{ left: `${xPct(idx)}%` }} />
              </div>
              <div className={`ekg-val ${v >= ELEVATED ? 'hot' : ''}`}>{v}</div>
            </div>
          );
        })}

        <div />
        <div className="ekg-axis">
          {months.map((m) => <span key={m.i} style={{ left: `${xPct(m.i)}%` }}>{m.label}</span>)}
        </div>
        <div />
      </div>
    </div>
  );
}

/** Small composite trace for portfolio rows. */
export function Sparkline({ values, phases }: { values: number[]; phases: Phase[] }) {
  const n = values.length;
  const W = (n - 1) * 10;
  return (
    <svg className="spark" viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" aria-hidden="true">
      <line className="threshold" x1={0} x2={W} y1={y(ELEVATED)} y2={y(ELEVATED)} />
      {values.slice(1).map((v, i) => (
        <line key={i} className={`spark-seg ph-${phases[i + 1]}`} x1={i * 10} x2={(i + 1) * 10} y1={y(values[i])} y2={y(v)} />
      ))}
    </svg>
  );
}
