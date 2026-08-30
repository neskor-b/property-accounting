import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useNavigate, useRouter, type LinkProps } from '@tanstack/react-router';

type BackButtonProps = {
  readonly fallbackTo: LinkProps['to'];
  /** Required only when `fallbackTo` names a route with path params, e.g. `/operations/$operationId`. */
  readonly fallbackParams?: LinkProps['params'];
};

// Prefers retracing the path the user actually took (preserving the list's search, filters and
// page) over `fallbackTo`, which only covers a screen mounted with no preceding history entry —
// a direct navigation, or a test (docs/rules/renderer.md §6).
export function BackButton({ fallbackTo, fallbackParams }: BackButtonProps) {
  const router = useRouter();
  const navigate = useNavigate();

  function goBack(): void {
    if (router.history.canGoBack()) {
      router.history.back();
      return;
    }
    navigate({ to: fallbackTo, params: fallbackParams });
  }

  return (
    <Button
      size="middle"
      type="text"
      aria-label="Назад"
      icon={<ArrowLeftOutlined aria-hidden="true" />}
      onClick={goBack}
    />
  );
}
