// The clipboard is an ambient capability, so it reaches a component through a hook rather than a
// prop (docs/rules/renderer.md §2). The returned function is not memoised: no hook depends on its
// identity, and §7 allows memoisation only for that or for a measured problem.
export function useClipboardCopy(): (text: string) => void {
  return (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };
}
