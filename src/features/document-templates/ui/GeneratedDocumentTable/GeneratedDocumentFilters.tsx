import { useState } from 'react';
import { Select } from 'antd';
import type { TemplateSummaryDto } from '../../../../shared/contracts';
import { FilterDrawer } from '../../../../renderer/lib/components';

export function GeneratedDocumentFilters({ templates, templateId, onChange }: {
  readonly templates: readonly TemplateSummaryDto[];
  readonly templateId: string | undefined;
  readonly onChange: (templateId: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(templateId);
  return (
      <FilterDrawer
        title="Фільтр за шаблоном"
        onOpen={() => setDraft(templateId)}
        onApply={() => onChange(draft)}
        onCancel={() => undefined}
      >
        <Select
          aria-label="Шаблон"
          placeholder="Усі шаблони"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          style={{ width: '100%' }}
          value={draft}
          options={templates.map((template) => ({ value: template.id, label: template.name }))}
          onChange={(value) => setDraft(value)}
        />
      </FilterDrawer>
  );
}
