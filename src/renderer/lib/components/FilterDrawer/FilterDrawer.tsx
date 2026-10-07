import { Button, Drawer } from 'antd';
import { useState } from 'react';
import styles from './FilterDrawer.module.css';

// Wide enough for a document label («Тип · номер · дата») and the type tabs without truncation,
// narrow enough to leave the table visible in the 1024 px minimum window.
const drawerWidth = 520;

type FilterDrawerProps = {
  readonly title: string;
  readonly onOpen: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly children: React.ReactNode;
};

/**
 * The «Фільтри» button and its drawer. Owns only whether it is open: `onOpen` fires before the
 * drawer shows (seed the draft there), `onApply` and `onCancel` fire as it closes.
 */
export function FilterDrawer({
  title,
  onOpen,
  onApply,
  onCancel,
  children,
}: FilterDrawerProps) {
  const [open, setOpen] = useState(false);

  function handleOpenClick(): void {
    onOpen();
    setOpen(true);
  }

  function handleApply(): void {
    onApply();
    setOpen(false);
  }

  function handleCancel(): void {
    onCancel();
    setOpen(false);
  }

  return (
    <>
      <Button onClick={handleOpenClick}>Фільтри</Button>
      <Drawer
        rootClassName={styles.drawer}
        title={title}
        size={drawerWidth}
        onClose={handleCancel}
        open={open}
        closable={{ 'aria-label': 'Закрити' }}
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button onClick={handleCancel}>Скасувати</Button>
            <Button type="primary" onClick={handleApply}>
              Застосувати
            </Button>
          </div>
        }
      >
        {children}
      </Drawer>
    </>
  );
}
