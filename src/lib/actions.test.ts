import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  api: {
    applyTweaks: vi.fn(async (ids: string[]) => ({ ok: ids, failed: [], restorePoint: false })),
    revertTweaks: vi.fn(async (ids: string[]) => ({ ok: ids, failed: [] })),
    tweakStates: vi.fn(async () => ({})),
    setSettings: vi.fn(async () => {}),
    appsRun: vi.fn(async (_a: string, ids: string[]) => ({ ok: ids, failed: [] })),
    appsInstalled: vi.fn(async () => []),
  },
}));

import { api } from "./api";
import { runApps, runBatch } from "./actions";
import { DEFAULT_SETTINGS, getState, setState } from "./store";

const pending = { a: "apply", b: "revert" } as const;

describe("runBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setState({ busy: null, toasts: [], pending: { ...pending } });
  });

  it("dry run keeps the queue and skips reverts", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: true } });
    await runBatch(["a"], ["b"], { restorePoint: true });
    expect(getState().pending).toEqual(pending);
    expect(api.revertTweaks).not.toHaveBeenCalled();
    expect(api.applyTweaks).toHaveBeenCalledWith(["a"], expect.objectContaining({ dryRun: true, restorePoint: false }), expect.any(Function));
  });

  it("dry run with only reverts does nothing", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: true } });
    await runBatch([], ["b"]);
    expect(api.applyTweaks).not.toHaveBeenCalled();
    expect(getState().pending).toEqual(pending);
  });

  it("real run clears what succeeded", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: false } });
    await runBatch(["a"], ["b"]);
    expect(getState().pending).toEqual({});
    expect(getState().busy).toBeNull();
  });

  it("keeps the queue when the batch throws", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: false } });
    vi.mocked(api.applyTweaks).mockRejectedValueOnce("no restore point");
    expect(await runBatch(["a"], ["b"])).toBe(false);
    expect(getState().pending).toEqual(pending);
    // The apply worked, then the revert threw: only the revert is still queued.
    vi.mocked(api.revertTweaks).mockRejectedValueOnce("broken");
    await runBatch(["a"], ["b"]);
    expect(getState().pending).toEqual({ b: "revert" });
  });
});

describe("runApps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setState({ busy: null, toasts: [] });
  });

  it("dry run installs nothing and says so", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: true } });
    expect(await runApps("install", ["a", "b"])).toBeNull();
    expect(api.appsRun).not.toHaveBeenCalled();
    expect(getState().toasts.length).toBe(1);
  });

  it("real run calls winget", async () => {
    setState({ settings: { ...DEFAULT_SETTINGS, dryRun: false } });
    await runApps("install", ["a"]);
    expect(api.appsRun).toHaveBeenCalled();
  });
});
