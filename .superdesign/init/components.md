# Shared UI Components

Framework primitives come from Ant Design 6.6.0. The codebase wraps only application-level behavior and composition.

## PageTitle

- Path: `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- Purpose: consistent page heading with optional back navigation.

```tsx
import type { ReactNode } from 'react';
import { Flex, Typography } from 'antd';
import type { LinkProps } from '@tanstack/react-router';
import { BackButton } from '../BackButton';

type PageTitleProps = {
  readonly id: string;
  readonly children: ReactNode;
  readonly fallbackTo?: LinkProps['to'];
};

export function PageTitle({ id, children, fallbackTo }: PageTitleProps) {
  const title = (
    <Typography.Title id={id} level={3} style={fallbackTo ? { margin: 0 } : undefined}>
      {children}
    </Typography.Title>
  );

  if (!fallbackTo) return title;

  return (
    <Flex gap="small" align="center" style={{ marginBottom: '1rem' }}>
      <BackButton fallbackTo={fallbackTo} />
      {title}
    </Flex>
  );
}
```

## BackButton

- Path: `src/renderer/lib/components/BackButton/BackButton.tsx`
- Purpose: icon-only back navigation preserving router history.

```tsx
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useNavigate, useRouter, type LinkProps } from '@tanstack/react-router';

type BackButtonProps = { readonly fallbackTo: LinkProps['to'] };

export function BackButton({ fallbackTo }: BackButtonProps) {
  const router = useRouter();
  const navigate = useNavigate();
  function goBack(): void {
    if (router.history.canGoBack()) {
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
```

## LoadingState

- Path: `src/renderer/lib/components/LoadingState/LoadingState.tsx`
- Purpose: centered loading state.

```tsx
import { Spin, Flex } from 'antd';
export type LoadingStateProps = { description?: string };
export function LoadingState({ description = 'Завантаження…' }: LoadingStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Spin description={description} />
    </Flex>
  );
}
```

## AlertState

- Path: `src/renderer/lib/components/AlertState/AlertState.tsx`
- Purpose: centered error state.

```tsx
import { Alert, Flex } from 'antd';
export type AlertStateProps = { description?: string };
export function AlertState({ description = 'Сталася помилка' }: AlertStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Alert type="error" showIcon title={description} />
    </Flex>
  );
}
```

## EmptyState

- Path: `src/renderer/lib/components/EmptyState/EmptyState.tsx`
- Purpose: centered empty state.

```tsx
import { Empty, Flex } from 'antd';
type EmptyStateProps = { description?: string };
export function EmptyState({ description }: EmptyStateProps) {
  return (
    <Flex flex={1} justify="center" align="center">
      <Empty description={description} />
    </Flex>
  );
}
```

## InventorySummary

- Path: `src/features/inventory/ui/InventorySummary/InventorySummary.tsx`
- Purpose: inventory quantity/value statistics and core metadata.

```tsx
import { Card, Col, Descriptions, Divider, Row, Statistic, Typography } from 'antd';
import dayjs from 'dayjs';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatInventoryHryvnia } from '../../lib/formatInventoryHryvnia';

type InventorySummaryProps = { inventory: InventorySummaryDto };

export function InventorySummary({ inventory }: InventorySummaryProps) {
  const accountingBook = inventory.bookName
    ? `${inventory.bookName}${inventory.sheet ? `, арк. ${inventory.sheet}` : ''}`
    : '—';
  return (
    <Card size="small">
      <Row gutter={32}>
        <Col span={8}>
          <Statistic
            title="Загальна кількість"
            value={inventory.totalQuantityMilli}
            formatter={() => formatQuantity(inventory.totalQuantityMilli, inventory.unit)}
          />
        </Col>
        <Col span={8}>
          <Statistic
            title="Ціна за одиницю"
            value={inventory.unitPriceMinor}
            formatter={() => formatInventoryHryvnia(inventory.unitPriceMinor)}
          />
        </Col>
        <Col span={8}>
          <Statistic
            title="Загальна вартість"
            value={inventory.totalValueMinor}
            formatter={() => formatInventoryHryvnia(inventory.totalValueMinor)}
          />
        </Col>
      </Row>
      <Divider />
      <Descriptions
        size="small"
        column={2}
        colon={false}
        items={[
          {
            key: 'inventoryNumber',
            label: 'Інвентарний номер',
            children: <Typography.Text copyable>{inventory.inventoryNumber}</Typography.Text>,
          },
          { key: 'accountingBook', label: 'Книга обліку', children: accountingBook },
          {
            key: 'createdAt',
            label: 'Створено',
            children: dayjs(inventory.createdAt).format('DD.MM.YYYY HH:mm'),
          },
          {
            key: 'updatedAt',
            label: 'Оновлено',
            children: dayjs(inventory.updatedAt).format('DD.MM.YYYY HH:mm'),
          },
        ]}
      />
    </Card>
  );
}
```
