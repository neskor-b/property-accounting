import { Col, Row, Statistic } from 'antd';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import type { HomeSummaryDto } from '../../../../shared/home/contract';
/** Four stock figures use the application theme and standard statistic presentation. */
export function KpiStrip({ summary }: { readonly summary: HomeSummaryDto }) {
  return (
    <Row gutter={[24, 16]}>
      <Col xs={24} sm={12} xl={6}>
        <Statistic title="Загальна вартість" value={formatHryvnia(summary.totalValueMinor)} />
      </Col>
      <Col xs={24} sm={12} xl={6}>
        <Statistic title="Позицій із залишком" value={summary.positionCount} />
      </Col>
      <Col xs={24} sm={12} xl={6}>
        <Statistic title="Місць зберігання" value={summary.locationCount} />
      </Col>
      <Col xs={24} sm={12} xl={6}>
        <Statistic title="Відповідальних осіб" value={summary.responsiblePersonCount} />
      </Col>
    </Row>
  );
}
