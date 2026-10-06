import { useState } from 'react';
import { useDebouncedCallback } from './hooks';

const searchDelayMilliseconds = 300;

/**
 * Owns the text typed into a search box whose committed value lives in the route.
 * - `text` is what the input shows; `setText` updates it on every keystroke.
 * - After a pause in typing, `commit` is called with the text, but only when it differs from
 *   `routeText`. The caller decides how to write it to the route (and reset paging).
 * - When `routeText` changes (history back/forward, reset), `text` follows it.
 */
export function useRouteSearchText(options: {
  readonly routeText: string;
  readonly commit: (text: string) => void;
}): { readonly text: string; readonly setText: (text: string) => void } {
  const { routeText, commit } = options;
  const [text, setText] = useState(routeText);
  const [followedRouteText, setFollowedRouteText] = useState(routeText);

  // Follow the route during render instead of in an effect: no extra commit with stale text.
  if (routeText !== followedRouteText) {
    setFollowedRouteText(routeText);
    setText(routeText);
  }

  useDebouncedCallback(
    () => {
      if (text !== routeText) {
        commit(text);
      }
    },
    searchDelayMilliseconds,
    [text],
  );

  return { text, setText };
}
