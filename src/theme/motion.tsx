import { MotionConfig, type Transition } from "motion/react";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import type { MotionProfile } from "./types";

export type AnimationSetting = "on" | "off" | "system";

interface Ctx {
  profile: MotionProfile;
  /** True when animation is fully off (user setting or reduced motion). */
  still: boolean;
  spring: Transition;
  /** Gentler spring for large surfaces such as pages. */
  page: Transition;
}

const MotionCtx = createContext<Ctx | null>(null);

function prefersReduced() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function MotionProvider({ profile, setting, children }: { profile: MotionProfile; setting: AnimationSetting; children: ReactNode }) {
  const value = useMemo<Ctx>(() => {
    const followSystem = setting === "system" && profile.reducedMotion !== "never";
    const still = setting === "off" || profile.reducedMotion === "always" || profile.durationScale === 0 || (followSystem && prefersReduced());
    const spring: Transition = still
      ? { duration: 0 }
      : { type: "spring", stiffness: profile.stiffness / Math.max(profile.durationScale, 0.1) ** 2, damping: profile.damping / Math.max(profile.durationScale, 0.1), mass: profile.mass };
    const page: Transition = still ? { duration: 0 } : { ...spring, stiffness: (spring as { stiffness: number }).stiffness * 0.7 };
    return { profile, still, spring, page };
  }, [profile, setting]);
  // CSS micro-interactions (press feedback) key off this flag.
  useEffect(() => {
    document.documentElement.dataset.still = String(value.still);
  }, [value.still]);
  return (
    <MotionCtx.Provider value={value}>
      <MotionConfig transition={value.spring} reducedMotion={value.still ? "always" : "never"}>
        {children}
      </MotionConfig>
    </MotionCtx.Provider>
  );
}

export function useMotion(): Ctx {
  const c = useContext(MotionCtx);
  if (!c) throw new Error("useMotion outside MotionProvider");
  return c;
}

/** Page enter/exit variants for the theme's transition style. */
export function pageVariants(kind: MotionProfile["transition"], still = false) {
  const v = variantsFor(kind);
  // The next page waits for this one to leave, so leaving is a short tween, not the theme's spring.
  return { ...v, exit: { ...v.exit, transition: still ? { duration: 0 } : { duration: 0.12, ease: "easeIn" as const } } };
}

function variantsFor(kind: MotionProfile["transition"]) {
  switch (kind) {
    case "slide":
      return { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -16 } };
    case "scale":
      return { initial: { opacity: 0, scale: 0.98 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 1.01 } };
    case "morph":
      return {
        initial: { opacity: 0, y: 28, scale: 0.97, filter: "blur(8px)" },
        animate: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" },
        exit: { opacity: 0, y: -12, scale: 0.99, filter: "blur(6px)" },
      };
    default:
      return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
  }
}
