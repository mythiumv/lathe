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
      <motion.span className="knob" layout whileTap={{ scaleX: 1.25 }} />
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
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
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

export function Sparkline({ data, data2, max, height = 64 }: { data: number[]; data2?: number[]; max?: number; height?: number }) {
  const w = 300;
  const top = max ?? Math.max(1, ...data, ...(data2 ?? []));
  const pts = (d: number[]) => d.map((v, i) => [(i / Math.max(1, d.length - 1)) * w, height - (Math.min(v, top) / top) * (height - 4) - 2]);
  const line = (d: number[]) => pts(d).map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" width="100%" height={height} aria-hidden>
      {data.length > 1 && <path className="area" d={`${line(data)} L${w},${height} L0,${height} Z`} />}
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
