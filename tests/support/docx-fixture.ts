import PizZip from 'pizzip';

export const splitRunsParagraph = '<w:p><w:r><w:t>Прошу пере</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>дати від Москал</w:t></w:r><w:r><w:t>енка Євгенія Васильовича</w:t></w:r></w:p>';

export const textBoxParagraph = `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><wps:wsp><wps:txbx><w:txbxContent><w:p><w:r><w:t>Напис у рамці</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:wsp></mc:Choice><mc:Fallback><v:shape><v:textbox><w:txbxContent><w:p><w:r><w:t>Напис у рамці</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></mc:Fallback></mc:AlternateContent></w:r></w:p>`;

export const twoRowHeaderTable = `<w:tbl>${Array.from({ length: 5 }, (_, row) => `<w:tr>${Array.from({ length: 3 }, (_, cell) => `<w:tc><w:p><w:r><w:t>Р${row + 1}К${cell + 1}</w:t></w:r></w:p>${row === 3 && cell === 0 ? '<w:p><w:r><w:t>Другий абзац</w:t></w:r></w:p>' : ''}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

export const emptyNumberedParagraph = '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:rPr><w:rFonts w:ascii="Times New Roman"/></w:rPr></w:pPr></w:p>';

export const paragraph = (text: string): string => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
export const numberedParagraph = (text: string): string => emptyNumberedParagraph.replace('</w:p>', `<w:r><w:t>${text}</w:t></w:r></w:p>`);
export const tableList = (list: string, column: string): string => `<w:tbl><w:tr><w:tc>${paragraph(`{#${list}}{${column}}`)}</w:tc><w:tc>${paragraph(`{/${list}}`)}</w:tc></w:tr></w:tbl>`;

export function buildDocx(bodyXml: string): Buffer {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>${bodyXml}</w:body></w:document>`);
  return zip.generate({ type: 'nodebuffer' });
}

export function buildDocxWithHeader(bodyXml: string, headerXml: string): Buffer {
  const zip = new PizZip(buildDocx(bodyXml));
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>');
  zip.file('word/header1.xml', `<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${headerXml}</w:hdr>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></w:sectPr></w:body></w:document>`);
  const types = zip.file('[Content_Types].xml')?.asText() ?? '';
  zip.file('[Content_Types].xml', types.replace('</Types>', '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'));
  return zip.generate({ type: 'nodebuffer' });
}
