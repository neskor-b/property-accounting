// A feature-published shell menu entry. `path: null` marks a section whose screen does
// not exist yet: it stays visible, because the six sections are part of the agreed shell,
// and inert, because navigating to a missing route is worse than doing nothing.
export type NavigationItem = {
  readonly key: string;
  readonly label: string;
  readonly path: string | null;
};
