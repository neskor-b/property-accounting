import { describe, expect, it } from 'vitest';
import { renderQrSvg } from '../../src/infrastructure/labels/label-qr-svg';

describe('renderQrSvg', () => {
  it('renders a QR code with Cyrillic content as inline SVG', () => {
    const svg = renderQrSvg('Найменування: Стілець');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('renders different content as different drawings', () => {
    expect(renderQrSvg('один')).not.toBe(renderQrSvg('два'));
  });
});
