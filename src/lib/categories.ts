import {
  Activity, AppWindow, Bell, BatteryCharging, Brush, Cpu, FolderOpen, Gamepad2, Gauge, Globe, HardDrive,
  LayoutPanelLeft, Lock, Rocket, Server, ShieldCheck, Sparkles, Trash2, Wrench, type LucideIcon,
} from "lucide-react";

export const CATEGORIES: { id: string; icon: LucideIcon }[] = [
  { id: "debloat", icon: Trash2 },
  { id: "privacy", icon: Lock },
  { id: "performance", icon: Gauge },
  { id: "gaming", icon: Gamepad2 },
  { id: "network", icon: Globe },
  { id: "services", icon: Server },
  { id: "explorer", icon: FolderOpen },
  { id: "taskbar", icon: LayoutPanelLeft },
  { id: "appearance", icon: Brush },
  { id: "power", icon: BatteryCharging },
  { id: "cleanup", icon: HardDrive },
  { id: "startup", icon: Rocket },
  { id: "security", icon: ShieldCheck },
  { id: "notifications", icon: Bell },
  { id: "hardware", icon: Cpu },
];

export const ICONS = { Activity, AppWindow, Sparkles, Wrench };

/** Distinct hues for the Home dial, derived from theme tokens. */
export const DIAL_COLORS = ["var(--c-accent)", "var(--c-info)", "var(--c-success)", "var(--c-warning)", "var(--c-danger)"];
