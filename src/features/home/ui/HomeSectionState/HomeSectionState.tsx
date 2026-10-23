import { Alert, Button, Flex, Skeleton } from 'antd';
import type { ReactNode } from 'react';

type SectionQuery<T> = {
  readonly data: T | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly refetch: () => unknown;
};
/** Local loading/failure feedback retains previous content after a failed background refresh. */
export function HomeSectionState<T>({
  query,
  label,
  children,
}: {
  readonly query: SectionQuery<T>;
  readonly label: string;
  readonly children: (value: T) => ReactNode;
}) {
  if (query.data === undefined)
    return query.isPending ? (
      <Skeleton active paragraph={{ rows: 3 }} />
    ) : (
      <Alert
        role="group"
        aria-live="off"
        type="error"
        title={`Не вдалося завантажити ${label}`}
        action={<Button onClick={() => void query.refetch()}>Повторити</Button>}
      />
    );
  return (
    <Flex vertical gap="middle">
      {query.isError && (
        <Alert
          role="group"
          aria-live="off"
          type="warning"
          title={`${label}: попередні дані не оновлено`}
          action={<Button onClick={() => void query.refetch()}>Повторити</Button>}
        />
      )}
      {children(query.data)}
    </Flex>
  );
}
