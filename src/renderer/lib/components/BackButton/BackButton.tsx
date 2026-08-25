import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useNavigate, type LinkProps } from '@tanstack/react-router';

type BackButtonProps = {
  readonly fallbackTo: LinkProps['to'];
};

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
