export type FakeScene = { id: string; label: string };

/** What the dev-only state switcher can do. Only exists in fake mode. */
export type FakeControls = {
  scenes: readonly FakeScene[];
  jump(id: string): void;
};
