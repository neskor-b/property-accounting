import { Collapse, Space, Typography } from 'antd';
import { docxtemplaterDocumentationUrl } from '../../../../shared/document-template-documentation';

export function MarkupHelp() {
  return (
    <Collapse
      size="small"
      items={[{
        key: 'word-markup',
        label: 'Як розмітити документ у Word',
        children: (
          <Space orientation="vertical" size="small">
            <Typography.Text>
              Поле: напишіть у Word <Typography.Text code>{'Начальнику {ПІБ}'}</Typography.Text>.
              {' '}Після заповнення форми отримаєте, наприклад, «Начальнику Олені Коваль».
            </Typography.Text>
            <Typography.Text>
              Список абзаців: окремий абзац <Typography.Text code>{'{#Позиції}'}</Typography.Text>, далі абзац
              {' '}<Typography.Text code>{'{Найменування} — {Кількість}'}</Typography.Text>, потім окремий абзац
              {' '}<Typography.Text code>{'{/Позиції}'}</Typography.Text>. Мітки <Typography.Text code>{'{#…}'}</Typography.Text> і
              {' '}<Typography.Text code>{'{/…}'}</Typography.Text> мають стояти кожна у своєму абзаці; створюйте абзаци клавішею Enter, не Shift+Enter.
            </Typography.Text>
            <Typography.Text>
              Список у таблиці: у рядку-зразку поставте <Typography.Text code>{'{#Позиції}'}</Typography.Text> на початку першої клітинки,
              {' '}<Typography.Text code>{'{Найменування}'}</Typography.Text> і <Typography.Text code>{'{Кількість}'}</Typography.Text> у клітинках,
              {' '}<Typography.Text code>{'{/Позиції}'}</Typography.Text> у кінці останньої клітинки.
            </Typography.Text>
            <Typography.Text type="secondary">
              Не підтримуються вкладені списки, інвертовані секції <Typography.Text code>{'{^…}'}</Typography.Text>,
              {' '}сирий XML <Typography.Text code>{'{@…}'}</Typography.Text> і мітки поточного контексту
              {' '}<Typography.Text code>{'{.}'}</Typography.Text> та <Typography.Text code>{'{#.}…{/.}'}</Typography.Text>.
            </Typography.Text>
            <Typography.Text type="secondary">
              Документація описує також можливості, які цей застосунок поки не підтримує.
              {' '}<Typography.Link href={docxtemplaterDocumentationUrl} target="_blank" rel="noopener noreferrer">
                Більше прикладів — документація docxtemplater
              </Typography.Link>
            </Typography.Text>
          </Space>
        ),
      }]}
    />
  );
}
