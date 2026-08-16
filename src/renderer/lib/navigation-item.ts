import type { LinkProps } from '@tanstack/react-router';

// A feature-published shell menu entry. `path: null` marks a section whose screen does
// not exist yet: it stays visible, because the six sections are part of the agreed shell,
// and inert, because navigating to a missing route is worse than doing nothing.
// The path is typed by the registered route tree: a typo is a compile error, not a runtime 404.
export type NavigationItem = {
  readonly key: string;
  readonly label: string;
  readonly path: LinkProps['to'] | null;
};
