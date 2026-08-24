import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useCanGoBack, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router';

type BackButtonProps = {
  readonly fallbackTo: LinkProps['to'];
};

// Prefers retracing the path the user actually took (preserving the list's search, filters and
// page) over `fallbackTo`, which only covers a screen mounted with no preceding history entry —
// a direct navigation, or a test (docs/rules/renderer.md §6).
export function BackButton({ fallbackTo }: BackButtonProps) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();

  function goBack(): void {
    if (canGoBack) {
      router.history.back();
      return;
    }
    navigate({ to: fallbackTo });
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
