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
              Відкрийте документ у Word, впишіть мітки у фігурних дужках у потрібних місцях і збережіть файл як DOCX.
              {' '}Після завантаження шаблону застосунок створить форму за назвами міток.
            </Typography.Text>
            <Typography.Text strong>1. Значення — {'{Назва поля}'}</Typography.Text>
            <Typography.Text>
              Мітка вставляє одне значення: ПІБ, посаду, дату, номер або інший текст.
              {' '}Наприклад, напишіть <Typography.Text code>{'Начальнику {ПІБ}'}</Typography.Text> і введіть у полі «ПІБ» значення «Олені Коваль».
              {' '}У документі буде «Начальнику Олені Коваль». Дати й числа вводьте одразу в потрібному вигляді, наприклад «29.09.2026» або «12 шт.».
              {' '}Однакову мітку можна повторити в кількох місцях — значення достатньо заповнити один раз.
            </Typography.Text>
            <Typography.Text strong>2. Список абзаців — {'{#Назва списку}…{/Назва списку}'}</Typography.Text>
            <Typography.Text>
              Мітка <Typography.Text code>{'{#Позиції}'}</Typography.Text> позначає початок списку, а
              {' '}<Typography.Text code>{'{/Позиції}'}</Typography.Text> — кінець. Текст між ними повториться для кожного доданого запису.
              {' '}У Word створіть три окремі абзаци:
            </Typography.Text>
            <Typography.Paragraph>
              <Typography.Text code>{'{#Позиції}'}</Typography.Text><br />
              <Typography.Text code>{'{Найменування} — {Кількість} шт.'}</Typography.Text><br />
              <Typography.Text code>{'{/Позиції}'}</Typography.Text>
            </Typography.Paragraph>
            <Typography.Text>
              У формі з’явиться список «Позиції» з колонками «Найменування» та «Кількість».
              {' '}Додайте, наприклад, записи «Стіл / 2» і «Стілець / 4» — у документі отримаєте два абзаци: «Стіл — 2 шт.» і «Стілець — 4 шт.».
              {' '}Мітки початку й кінця мають стояти кожна у своєму абзаці без іншого тексту та зайвих пробілів.
              {' '}Створюйте абзаци клавішею Enter, не Shift+Enter. Для нумерованого або маркованого списку застосуйте відповідне оформлення Word до абзацу між мітками.
            </Typography.Text>
            <Typography.Text strong>3. Таблиця — повторення рядка</Typography.Text>
            <Typography.Text>
              Створіть у Word звичайну таблицю із заголовком і одним рядком-зразком.
              {' '}Для двох колонок «Найменування» та «Кількість» заповніть клітинки рядка-зразка так:
            </Typography.Text>
            <Typography.Paragraph>
              Перша клітинка: <Typography.Text code>{'{#Позиції}{Найменування}'}</Typography.Text><br />
              Друга клітинка: <Typography.Text code>{'{Кількість}{/Позиції}'}</Typography.Text>
            </Typography.Paragraph>
            <Typography.Text>
              Обидві мітки списку мають бути в одному рядку: початок — у першій клітинці, кінець — в останній.
              {' '}Для кожного запису зі списку «Позиції» застосунок створить окремий рядок таблиці. Заголовок залишиться один.
              {' '}Якщо потрібне лише одне значення в клітинці без повторення рядка, вставте звичайну мітку, наприклад <Typography.Text code>{'{ПІБ}'}</Typography.Text>.
            </Typography.Text>
            <Typography.Text strong>Правила заповнення</Typography.Text>
            <Typography.Text>
              Використовуйте одинарні дужки <Typography.Text code>{'{ПІБ}'}</Typography.Text>, а назви в мітках початку та кінця списку пишіть однаково.
              {' '}Для поля й списку обирайте різні назви. Той самий список можна використати і в абзацах, і в таблиці — дані заповнюються один раз.
              {' '}Тип поля (дата, довідник, майно, особа й її реквізити) і відмінок для полів особи задаються на сторінці «Налаштуйте заповнення»: натисніть на спосіб заповнення потрібного поля, змініть налаштування й натисніть «Застосувати».
              {' '}Незаповнене поле заміниться порожнім текстом. Якщо у списку немає записів, його повторювані абзаци або рядок-зразок не потраплять у документ.
            </Typography.Text>
            <Typography.Text type="secondary">
              Не підтримуються вкладені списки, інвертовані секції <Typography.Text code>{'{^…}'}</Typography.Text>,
              {' '}сирий XML <Typography.Text code>{'{@…}'}</Typography.Text> і мітки поточного контексту
              {' '}<Typography.Text code>{'{.}'}</Typography.Text> та <Typography.Text code>{'{#.}…{/.}'}</Typography.Text>.
              {' '}Умови «так/ні», формули, вставлення зображень, HTML та інших документів через спеціальні теги також недоступні.
              {' '}Мітки <Typography.Text code>{'{#…}…{/…}'}</Typography.Text> у цьому застосунку використовуйте для списків.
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
