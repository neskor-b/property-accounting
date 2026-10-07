import { Input } from 'antd';
import { useRouteSearchText } from '../../use-route-search-text';

type RouteSearchFieldProps = {
  /** Accessible name and placeholder: what the search identifies. */
  readonly label: string;
  /** The search text committed to the route; the field follows it when the route changes. */
  readonly routeText: string;
  /** Receives the typed text after a pause in typing; the list's model writes it to the route. */
  readonly onCommit: (text: string) => void;
};

/**
 * The search box of a list screen. Owns the text being typed, so a keystroke re-renders this field
 * alone; the list re-renders once, when `onCommit` has changed the route.
 */
export function RouteSearchField({ label, routeText, onCommit }: RouteSearchFieldProps) {
  const { text, setText } = useRouteSearchText({ routeText, commit: onCommit });

  return (
    <Input.Search
      aria-label={label}
      type="search"
      allowClear
      placeholder={label}
      style={{ maxWidth: 560, flex: 1 }}
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}
