import { Typography } from 'antd';

/** The title of one group on the labels screen; the three groups share this one look. */
export function LabelSectionTitle({ children }: { readonly children: string }) {
  return (
    <Typography.Title level={5} style={{ margin: 0 }}>
      {children}
    </Typography.Title>
  );
}
