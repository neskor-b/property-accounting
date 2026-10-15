import { describe, expect, it } from 'vitest';
import { renderCodeSvg } from '../../src/infrastructure/labels/label-code-svg';

describe('renderCodeSvg', () => {
  it('renders a QR code with Cyrillic content as inline SVG', () => {
    const svg = renderCodeSvg('QR', 'Найменування: Стілець');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('renders a Code 128 barcode as inline SVG', () => {
    expect(renderCodeSvg('BARCODE', 'INV-001').startsWith('<svg')).toBe(true);
  });

  it('renders different content as different drawings', () => {
    expect(renderCodeSvg('QR', 'один')).not.toBe(renderCodeSvg('QR', 'два'));
  });
});
