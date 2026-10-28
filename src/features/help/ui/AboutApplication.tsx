import { useState } from 'react';
import { InfoCircleOutlined, LinkedinOutlined } from '@ant-design/icons';
import { Button, Divider, Flex, Image, Modal, Space, Typography } from 'antd';
import appIcon from '../../../../assets/app-icon.png';
import { developerLinkedInUrl } from '../../../shared/developer-profile';

/** Owns the help header’s About trigger and its informational dialog. */
export function AboutApplication() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="link"
        size="small"
        icon={<InfoCircleOutlined aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        Про застосунок
      </Button>
      <Modal
        title="Про застосунок"
        open={open}
        width={420}
        closable={{ 'aria-label': 'Закрити' }}
        onCancel={() => setOpen(false)}
        footer={<Button onClick={() => setOpen(false)}>Закрити</Button>}
      >
        <Flex vertical gap="middle">
          <Flex vertical align="center" gap="middle">
            <Image
              src={appIcon}
              width={80}
              height={80}
              alt=""
              preview={false}
              styles={{ image: { borderRadius: 'var(--ant-border-radius)' } }}
            />
            <Space orientation="vertical" align="center" size={0}>
              <Typography.Title level={2}>AssetLedger</Typography.Title>
              <Typography.Text type="secondary">
                Версія {import.meta.env.VITE_APP_VERSION}
              </Typography.Text>
            </Space>
            <Typography.Text type="secondary">Локальний облік майна</Typography.Text>
          </Flex>
          <Divider size="small" />
          <Flex vertical align="center" gap="small">
            <Typography.Text type="secondary">Розробник</Typography.Text>
            <Typography.Paragraph>
              <Typography.Link
                href={developerLinkedInUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Богдан Нескорожений — профіль у LinkedIn"
              >
                <LinkedinOutlined aria-hidden="true" /> Богдан Нескорожений
              </Typography.Link>
            </Typography.Paragraph>
          </Flex>
        </Flex>
      </Modal>
    </>
  );
}
