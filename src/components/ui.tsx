import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Risk } from "../lib/types";
import { useMotion } from "../theme/motion";

export function Switch({ checked, queued, disabled, label, onChange }: { checked: boolean; queued?: boolean; disabled?: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      data-queued={queued || undefined}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      {/* Animate only when the switch itself flips, not when its row moves in the list. */}
      <motion.span className="knob" layout="position" layoutDependency={checked} whileTap={{ scaleX: 1.25 }} />
    </button>
  );
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const { t } = useTranslation();
  return <span className={`risk risk-${risk}`}>{t(`risk.${risk}`)}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const id = useRef(`seg-${Math.random().toString(36).slice(2)}`).current;
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={id} className="seg-bg" />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    // Start in the first text field when there is one, so the user can type straight away.
    (ref.current?.querySelector<HTMLElement>("textarea, input:not([type=checkbox]):not([type=radio])") ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !ref.current) return;
      // Keep Tab inside the dialog while it is open.
      const items = [...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select, textarea, a[href], [tabindex='0']")];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`dialog${wide ? " wide" : ""}`}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
          >
            <div className="row spread">
              <h2>{title}</h2>
              <button className="btn ghost small" onClick={onClose} aria-label={t("common.close")}>
                <X size={18} />
              </button>
            </div>
            {children}
            {footer && <div className="row" style={{ justifyContent: "flex-end" }}>{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Press and hold for `ms` to confirm. Releasing early cancels. */
export function HoldButton({ ms = 3000, onDone, children, holdingLabel }: { ms?: number; onDone: () => void; children: ReactNode; holdingLabel: string }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number>(0);
  const start = () => {
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onDone();
    }, ms);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="btn hold"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && start()}
      onKeyUp={stop}
      onBlur={stop}
    >
      <motion.div className="fill" initial={false} animate={{ scaleX: holding ? 1 : 0 }} transition={holding ? { duration: ms / 1000, ease: "linear" } : { duration: 0.2 }} />
      <span>{holding ? holdingLabel : children}</span>
    </button>
  );
}

/** Line chart over a fixed window of `slots` samples, newest on the right, so it never stretches while filling. */
export function Sparkline({ data, data2, max, height = 64, slots = 60 }: { data: number[]; data2?: number[]; max?: number; height?: number; slots?: number }) {
  const w = 300;
  const top = max ?? Math.max(1, ...data, ...(data2 ?? []));
  const step = w / (slots - 1);
  const pts = (d: number[]) => d.map((v, i) => [w - (d.length - 1 - i) * step, height - (Math.min(v, top) / top) * (height - 4) - 2]);
  const line = (d: number[]) => pts(d).map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" width="100%" height={height} aria-hidden>
      <line className="spark-base" x1={0} x2={w} y1={height - 1} y2={height - 1} />
      {data.length > 1 && <path className="area" d={`${line(data)} L${w},${height} L${pts(data)[0][0]},${height} Z`} />}
      {data.length > 1 && <path className="line" d={line(data)} />}
      {data2 && data2.length > 1 && <path className="line2" d={line(data2)} />}
    </svg>
  );
}

/** Stagger helper for list entrance, scaled by the theme's motion profile. */
export function useStagger() {
  const { profile, still } = useMotion();
  return (i: number) => (still ? 0 : Math.min(i, 12) * profile.stagger);
}

/** Small progress ring, the app's signature mark (matches the Home dial). */
export function Ring({ value, total, size = 18, stroke = 2.5, color = "var(--c-accent)" }: { value: number; total: number; size?: number; stroke?: number; color?: string }) {
  const r = (size - stroke) / 2;
  const frac = total ? value / total : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="ring">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-border)" strokeWidth={stroke} />
      {frac > 0 && (
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`} initial={false} animate={{ pathLength: frac }}
        />
      )}
    </svg>
  );
}

/** Empty or waiting state: says what is missing and offers the next action. */
export function EmptyState({ icon: Icon, title, body, children, busy }: { icon: React.ComponentType<{ size?: number }>; title: string; body?: string; children?: React.ReactNode; busy?: boolean }) {
  return (
    <div className="panel empty-state" data-busy={busy || undefined}>
      <span className="empty-icon"><Icon size={22} /></span>
      <h2>{title}</h2>
      {body && <p className="muted">{body}</p>}
      {children && <div className="row" style={{ justifyContent: "center" }}>{children}</div>}
    </div>
  );
}
