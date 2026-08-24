import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useNavigate, type LinkProps } from '@tanstack/react-router';

type BackButtonProps = {
  readonly fallbackTo: LinkProps['to'];
};

// Prefers retracing the path the user actually took (preserving the list's search, filters and
// page) over `fallbackTo`, which only covers a screen mounted with no preceding history entry —
// a direct navigation, or a test (docs/rules/renderer.md §6).
export function BackButton({ fallbackTo }: BackButtonProps) {
  const navigate = useNavigate();

  function goBack(): void {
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
