import { For, onCleanup, Show } from 'solid-js';
import { t, type Text } from './i18n';
import { type Key, pin } from './nav';

// Left and right belong to the slider in focus.
const sliders = new Map<Element, (by: number) => void>();
export function sliderKey(key: Key): boolean {
  const slide = document.activeElement && sliders.get(document.activeElement);
  if (!slide || (key !== 'left' && key !== 'right')) return false;
  slide(key === 'left' ? -1 : 1);
  return true;
}

/** A number to set by pressing left and right, or with the pointer. `set` gets what is asked for, which may lie outside the range. `marks` shows the steps, and the pointer keeps to them too. */
export function Slider(p: { name: Text; value: number; from: number; to: number; step: number; set: (v: number) => void; track?: string; knob?: string; shown?: string; marks?: boolean }) {
  let track!: HTMLSpanElement;
  const point = (e: MouseEvent) => {
    const b = track.getBoundingClientRect(), by = p.marks ? p.step : 1;
    p.set(p.from + Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (p.to - p.from) / by) * by);
  };
  // From OK going down until it is let go, the pointer belongs to this slider, wherever the hand drifts.
  let held = false;
  const drag = (e: MouseEvent) => { if (e.buttons & 1) point(e); else drop(); }; // let go outside the window
  function drop(): void {
    document.removeEventListener('mousemove', drag);
    document.removeEventListener('mouseup', drop);
    pin(held = false);
  }
  const grab = (e: MouseEvent) => {
    if (e.button) return;
    held = true;
    pin(true);
    document.addEventListener('mousemove', drag);
    document.addEventListener('mouseup', drop);
    point(e);
  };
  onCleanup(() => { if (held) drop(); });
  const marks = () => Array.from({ length: Math.round((p.to - p.from) / p.step) + 1 }, (_, i) => (i * p.step / (p.to - p.from)) * 100);
  const listen = (e: HTMLElement) => { sliders.set(e, (by) => p.set(p.value + by * p.step)); onCleanup(() => sliders.delete(e)); };
  return <button class="slider" data-nav role="slider" aria-label={t(p.name)} aria-valuemin={p.from} aria-valuemax={p.to} aria-valuenow={p.value} ref={listen}
    onMouseDown={grab}>
    <span class="name">{t(p.name)}</span>
    <span class="track" ref={track} style={{ background: p.track }}><Show when={p.marks}><For each={marks()}>{(at) => <span class="mark" style={{ left: at + '%' }} />}</For></Show><span class="knob" style={{ left: `${((p.value - p.from) / (p.to - p.from)) * 100}%`, background: p.knob }} /></span>
    {p.shown && <span class="shown">{p.shown}</span>}
  </button>;
}
