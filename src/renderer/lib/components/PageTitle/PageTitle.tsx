import type { ReactNode } from 'react';
import { Flex, Typography } from 'antd';
import type { LinkProps } from '@tanstack/react-router';
import { BackButton } from '../BackButton';

type PageTitleProps = {
  readonly id: string;
  readonly children: ReactNode;
  /** A list or landing screen omits this: there is nothing to return to (specification §8). */
  readonly fallbackTo?: LinkProps['to'];
  /** Required only when `fallbackTo` names a route with path params, e.g. `/operations/$operationId`. */
  readonly fallbackParams?: LinkProps['params'];
};

export function PageTitle({ id, children, fallbackTo, fallbackParams }: PageTitleProps) {
  const title = (
    <Typography.Title id={id} level={3} style={fallbackTo ? { margin: 0 } : undefined}>
      {children}
    </Typography.Title>
  );

  if (!fallbackTo) {
    return title;
  }

  return (
    <Flex gap="small" align="center" style={{ marginBottom: '1rem' }}>
      <BackButton fallbackTo={fallbackTo} fallbackParams={fallbackParams} />
      {title}
    </Flex>
  );
}
