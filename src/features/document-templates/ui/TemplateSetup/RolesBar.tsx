import { CloseOutlined, DatabaseOutlined, PlusOutlined, UserOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Flex, Popconfirm, Tag, Typography } from 'antd';
import { useState } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { TemplateFieldRoleDto, TemplateRoleDto } from '../../../../shared/contracts';
import { useTemplateRoleDeleteMutation, useTemplateRoleRenameMutation } from '../../api/document-template-api';
import { fieldsOfRole } from '../../model/template-roles';
import { RoleCreateModal } from './RoleCreateModal';
import styles from './TemplateSetup.module.css';

type Props = {
  readonly templateId: string;
  readonly list: string | null;
  // Only the roles of this scope.
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
};

export function RolesBar({ templateId, list, roles, fieldRoles }: Props) {
  const { notification } = AntdApp.useApp();
  const rename = useTemplateRoleRenameMutation(templateId);
  const remove = useTemplateRoleDeleteMutation(templateId);
  const [creating, setCreating] = useState(false);

  async function renameRole(role: TemplateRoleDto, name: string): Promise<void> {
    if (name.trim() === '' || name === role.name) return;
    try {
      await rename.mutateAsync({ roleId: role.id, name });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося перейменувати роль'));
    }
  }

  async function removeRole(role: TemplateRoleDto): Promise<void> {
    try {
      await remove.mutateAsync(role.id);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося видалити роль'));
    }
  }

  return (
    <Flex align="center" gap="small" wrap className={styles.rolesBar}>
      <Typography.Text strong>Особи та майно</Typography.Text>
      {roles.map((role) => (
        <Tag
          key={role.id}
          icon={role.kind === 'PERSON' ? <UserOutlined aria-hidden="true" /> : <DatabaseOutlined aria-hidden="true" />}
          style={{ marginInlineEnd: 0 }}
        >
          <Typography.Text editable={{ text: role.name, onChange: (name) => void renameRole(role, name), tooltip: 'Перейменувати' }}>
            {role.name}
          </Typography.Text>
          <Popconfirm
            title={`Видалити роль «${role.name}»?`}
            description={`Поля ролі стануть текстовими: ${fieldsOfRole(fieldRoles, role.id).length}`}
            okText="Видалити"
            cancelText="Скасувати"
            okButtonProps={{ danger: true }}
            onConfirm={() => removeRole(role)}
          >
            <Button type="text" size="small" icon={<CloseOutlined aria-hidden="true" />} aria-label={`Видалити роль «${role.name}»`} />
          </Popconfirm>
        </Tag>
      ))}
      <Button size="small" icon={<PlusOutlined aria-hidden="true" />} onClick={() => setCreating(true)}>
        Додати роль
      </Button>
      {creating ? <RoleCreateModal templateId={templateId} list={list} onClose={() => setCreating(false)} /> : null}
    </Flex>
  );
}
