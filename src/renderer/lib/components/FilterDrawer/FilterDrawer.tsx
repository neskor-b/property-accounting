import { Button, Drawer } from 'antd';
import { useState } from 'react';
import styles from './FilterDrawer.module.css';

type FilterDrawerProps = {
  readonly title: string;
  readonly onOpen: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly children: React.ReactNode;
};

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
