import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  api: {
    applyTweaks: vi.fn(async (ids: string[]) => ({ ok: ids, failed: [], restorePoint: false })),
    revertTweaks: vi.fn(async (ids: string[]) => ({ ok: ids, failed: [] })),
    tweakStates: vi.fn(async () => ({})),
    setSettings: vi.fn(async () => {}),
  },
}));

import { api } from "./api";
import { runBatch } from "./actions";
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
});
