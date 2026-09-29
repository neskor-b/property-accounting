import { getRouteApi } from '@tanstack/react-router';
import { Alert, App as AntdApp, Button, Space, Typography } from 'antd';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { TemplateDetailsDto } from '../../../../shared/contracts';
import { Page } from '../../../../renderer/lib/components';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useTemplateQuery, useTemplateSaveLayoutMutation } from '../../api/document-template-api';
import { layoutDraftReducer, type TextAddress } from '../../model/layout-draft';
import { findSameText, type SelectionAddressResult } from '../../model/selection-address';
import { FieldDialog, type FieldValues } from '../../ui/FieldDialog/FieldDialog';
import { LayoutPanel } from '../../ui/LayoutPanel/LayoutPanel';
import { MarkingSheet } from '../../ui/MarkingSheet/MarkingSheet';
import { SelectionToolbar } from '../../ui/SelectionToolbar/SelectionToolbar';
import { TemplateRenameModal } from '../../ui/TemplateTable/TemplateRenameModal';
import styles from './TemplateMarkingPage.module.css';

const markingRoute = getRouteApi('/tools/document-templates/$templateId');

type SelectionState = { result: SelectionAddressResult; text: string };
type DialogState =
  | { kind: 'new'; at: TextAddress; text: string }
  | { kind: 'add'; key: string; at: TextAddress; text: string }
  | { kind: 'edit'; key: string };

function TemplateMarkingEditor({ details }: { readonly details: TemplateDetailsDto }) {
  const { notification } = AntdApp.useApp();
  const [layout, dispatch] = useReducer(layoutDraftReducer, details.layout);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const toolbarInteraction = useRef(false);
  const toolbarPopupOpen = useRef(false);
  const save = useTemplateSaveLayoutMutation(details.template.id);

  useEffect(() => {
    function selectionChanged(): void {
      const browserSelection = window.getSelection();
      if ((!browserSelection || browserSelection.isCollapsed) && !toolbarInteraction.current) setSelection(null);
    }
    function pointerReleased(): void {
      window.setTimeout(() => { if (!toolbarPopupOpen.current) toolbarInteraction.current = false; }, 0);
    }
    document.addEventListener('selectionchange', selectionChanged);
    document.addEventListener('pointerup', pointerReleased);
    return () => {
      document.removeEventListener('selectionchange', selectionChanged);
      document.removeEventListener('pointerup', pointerReleased);
    };
  }, []);
  const dirty = JSON.stringify(layout) !== JSON.stringify(details.layout);
  const selectedAt = selection?.result.ok ? selection.result.at : null;
  const candidate = dialog && dialog.kind !== 'edit' ? dialog : null;
  const same = candidate && candidate.text
    ? findSameText(details.view, candidate.text, [...layout.marks.map((mark) => mark.at), candidate.at])
      .filter((at) => at.paragraph !== candidate.at.paragraph)
    : [];

  function beginCreate(): void {
    if (selectedAt) setDialog({ kind: 'new', at: selectedAt, text: selection?.text ?? '' });
  }

  function beginAdd(key: string): void {
    if (selectedAt) setDialog({ kind: 'add', key, at: selectedAt, text: selection?.text ?? '' });
  }

  function finishField(values: FieldValues): void {
    if (!dialog) return;
    if (dialog.kind === 'edit') {
      dispatch({ type: 'UPDATE_FIELD', key: dialog.key, label: values.label, kind: values.kind });
    } else {
      const marks = [dialog.at, ...(values.allSame ? same : [])];
      if (dialog.kind === 'new') dispatch({ type: 'ADD_FIELD', label: values.label, kind: values.kind, marks });
      else {
        dispatch({ type: 'UPDATE_FIELD', key: dialog.key, label: values.label, kind: values.kind });
        dispatch({ type: 'ADD_MARKS', target: { field: dialog.key }, marks });
      }
    }
    setDialog(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }

  async function saveLayout(): Promise<void> {
    try {
      await save.mutateAsync(layout);
      setSaveError(null);
      notification.success({ title: 'Розмітку збережено' });
    } catch (error) {
      const message = error instanceof RendererError ? error.message : 'Не вдалося зберегти розмітку';
      setSaveError(message);
      notification.error(failureNotification(error, message));
    }
  }

  const editing = dialog && dialog.kind !== 'new'
    ? layout.fields.find((field) => field.key === dialog.key)
    : undefined;

  return (
    <Page
      title={<Space size="small"><span>{details.template.name}</span><Button type="link" onClick={() => setRenaming(true)}>Змінити назву</Button></Space>}
      subtitle="Розмітка шаблону"
      backTo="/tools/document-templates"
      actions={<Button type="primary" disabled={!dirty} loading={save.isPending} onClick={() => void saveLayout()}>Зберегти</Button>}
    >
      <div className={styles.content}>
        {saveError ? <Alert type="error" showIcon title={saveError} /> : null}
        <SelectionToolbar
          result={selection?.result ?? null}
          fields={layout.fields}
          onCreate={beginCreate}
          onAdd={beginAdd}
          onInteractionStart={() => { toolbarInteraction.current = true; }}
          onPopupOpenChange={(open) => {
            toolbarPopupOpen.current = open;
            toolbarInteraction.current = open;
            if (!open && window.getSelection()?.isCollapsed) window.setTimeout(() => setSelection(null), 0);
          }}
        />
        <div className={styles.columns}>
          <MarkingSheet
            view={details.view}
            layout={layout}
            onSelection={(result, text) => setSelection(result ? { result, text } : null)}
            onMarkEdit={(mark) => { if ('field' in mark.target) setDialog({ kind: 'edit', key: mark.target.field }); }}
            onMarkRemove={(at) => dispatch({ type: 'REMOVE_MARK', at })}
            onEmptyParagraph={(at) => { setSelection({ result: { ok: true, at }, text: '' }); setDialog({ kind: 'new', at, text: '' }); }}
          />
          <LayoutPanel
            layout={layout}
            onEditField={(key) => setDialog({ kind: 'edit', key })}
            onRemoveField={(key) => dispatch({ type: 'REMOVE_FIELD', key })}
            onReorder={(section, from, to) => dispatch({ type: 'REORDER', section, from, to })}
          />
        </div>
      </div>
      {dialog ? <FieldDialog key={`${dialog.kind}-${dialog.kind === 'new' ? 'new' : dialog.key}`} initial={editing} sameCount={same.length} onSubmit={finishField} onClose={() => setDialog(null)} /> : null}
      {renaming ? <TemplateRenameModal template={details.template} onClose={() => setRenaming(false)} /> : null}
    </Page>
  );
}

export function TemplateMarkingPage() {
  const { templateId } = markingRoute.useParams();
  const details = useTemplateQuery(templateId);
  if (details.isLoading) return <Page title="Розмітка шаблону" backTo="/tools/document-templates"><Typography.Text>Завантаження шаблону…</Typography.Text></Page>;
  if (details.isError || !details.data) return (
    <Page title="Розмітка шаблону" backTo="/tools/document-templates">
      <Alert type="error" showIcon title={details.error instanceof RendererError ? details.error.message : 'Не вдалося завантажити шаблон'} />
    </Page>
  );
  return <TemplateMarkingEditor key={templateId} details={details.data} />;
}
