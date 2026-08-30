import { ConfigProvider } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import ukUA from 'antd/locale/uk_UA';
import { createAppRouter } from '../router';
import { appTheme } from '../theme';

function createRendererQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
}

export function App({
  history,
  queryClient,
}: {
  readonly history?: RouterHistory;
  readonly queryClient?: QueryClient;
}) {
  // The fallback client is created once per mount; production passes neither prop.
  const [fallbackQueryClient] = useState(createRendererQueryClient);
  const [router] = useState(() => createAppRouter(history));
  return (
    <QueryClientProvider client={queryClient ?? fallbackQueryClient}>
      <ConfigProvider locale={ukUA} theme={appTheme}>
        <RouterProvider router={router} />
      </ConfigProvider>
    </QueryClientProvider>
  );
}
