import { App as AntdApp, ConfigProvider } from 'antd';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import ukUA from 'antd/locale/uk_UA';
import { createAppRouter } from '../router';
import { appModalConfig } from '../modal-config';
import { appTheme } from '../theme';
import { BalanceRebuildProvider } from '../BalanceRebuildProvider';
import { BackupGuardProvider, recordDataChange } from '../../../features/data';

function createRendererQueryClient(): QueryClient {
  return new QueryClient({
    // The one place a database change is recorded for the backup reminder; see `mutation-meta.ts`.
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _context, mutation) => {
        if (mutation.meta?.changesData !== false) recordDataChange(new Date());
      },
    }),
    defaultOptions: {
      // `always`: the data source is local IPC, so the browser's online state must never pause a call.
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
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
      <ConfigProvider locale={ukUA} theme={appTheme} modal={appModalConfig}>
        <AntdApp
          component={false}
          notification={{ placement: 'topRight', duration: 6, pauseOnHover: true }}
        >
          <BackupGuardProvider>
            <BalanceRebuildProvider>
              <RouterProvider router={router} />
            </BalanceRebuildProvider>
          </BackupGuardProvider>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
