// Builds a real .docx file in the browser. Maths becomes native Word equations (OMML).

const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- MathML (from KaTeX) -> OMML (Word) ----------
const NARY = '∫∬∭∮∑∏⋃⋂';
const ACCENTS = { '⃗': '⃗', '→': '⃗', '^': '̂', 'ˆ': '̂', '~': '̃', '˜': '̃', '˙': '̇', '¨': '̈', 'ˉ': '̅', 'ˇ': '̌', '˘': '̆', '´': '́', '`': '̀' };
const RELATION = /^[=<>≤≥≈≠∝→⇒⇔≡,;]$/;

const kids = n => [...n.children];
const mrun = (text, props = '') => `<m:r>${props ? `<m:rPr>${props}</m:rPr>` : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
const plain = '<m:sty m:val="p"/>';
const el = (tag, inner) => `<m:${tag}>${inner || mrun('\u200B')}</m:${tag}>`;
const isEmpty = n => !n.textContent.trim() && !n.querySelector('mtable');

const narySymbol = n => {
  const base = /^(msub|msup|msubsup|munder|mover|munderover)$/.test(n.localName) ? n.children[0] : n;
  const t = base?.textContent.trim();
  return base?.localName === 'mo' && t.length === 1 && NARY.includes(t) ? t : '';
};

function nary(node, rest) {
  const chr = narySymbol(node);
  const [, a, b] = node.children;
  const t = node.localName;
  const sub = /^(msub|msubsup|munder|munderover)$/.test(t) ? a : null;
  const sup = /^(msup|mover)$/.test(t) ? a : /^(msubsup|munderover)$/.test(t) ? b : null;
  const loc = /^(munder|mover|munderover)$/.test(t) ? 'undOvr' : 'subSup';
  return `<m:nary><m:naryPr><m:chr m:val="${chr}"/><m:limLoc m:val="${loc}"/>${sub ? '' : '<m:subHide m:val="1"/>'}${sup ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>` +
    `<m:sub>${sub ? one(sub) : ''}</m:sub><m:sup>${sup ? one(sup) : ''}</m:sup>${el('e', seq(rest))}</m:nary>`;
}

// A row of siblings. Integrals, sums and pre-scripts need to see what follows them.
function seq(nodes) {
  let out = '';
  const upright = x => x?.localName === 'mi' && x.getAttribute('mathvariant') === 'normal';
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (upright(n) && upright(nodes[i + 1])) {
      // Keep symbols such as "Th" or "cm" together as one upright word.
      let word = n.textContent;
      while (upright(nodes[i + 1])) word += nodes[++i].textContent;
      out += mrun(word, plain);
    } else if (/^(msub|munder)$/.test(n.localName) && /^(lim|max|min)$/.test(n.children[0].textContent) && nodes[i + 2]) {
      // "lim x->0" is a function applied to what follows it.
      const arg = nodes[i + 1].textContent === '\u2061' ? i + 2 : i + 1;
      const name = `<m:limLow>${el('e', mrun(n.children[0].textContent, '<m:nor/>'))}${el('lim', one(n.children[1]))}</m:limLow>`;
      out += `<m:func>${el('fName', name)}${el('e', one(nodes[arg]))}</m:func>`;
      i = arg;
    } else 
    if (narySymbol(n)) {
      let j = i + 1;
      while (j < nodes.length && !narySymbol(nodes[j]) && !(nodes[j].localName === 'mo' && RELATION.test(nodes[j].textContent))) j++;
      // A "+" or "−" just before the next integral does not belong inside this one.
      if (j - 1 > i && narySymbol(nodes[j] || n.ownerDocument.body) && /^[+\u2212-]$/.test(nodes[j - 1].textContent)) j--;
      out += nary(n, nodes.slice(i + 1, j));
      i = j - 1;
    } else if (/^(msub|msup|msubsup)$/.test(n.localName) && isEmpty(n.children[0]) && nodes[i + 1]) {
      // Nuclear notation such as {}^{238}_{92}U
      const [, a, b] = n.children;
      const sub = n.localName === 'msup' ? '' : one(a);
      const sup = n.localName === 'msup' ? one(a) : n.localName === 'msubsup' ? one(b) : '';
      out += `<m:sPre>${el('sub', sub)}${el('sup', sup)}${el('e', one(nodes[++i]))}</m:sPre>`;
    } else out += one(n);
  }
  return out;
}

function fenced(open, close, inner) {
  const bar = c => c.replace('\u2223', '|').replace('\u2225', '\u2016');
  return `<m:d><m:dPr><m:begChr m:val="${esc(bar(open))}"/><m:endChr m:val="${esc(bar(close))}"/></m:dPr>${el('e', inner)}</m:d>`;
}

function table(n) {
  const rows = kids(n).filter(r => r.localName === 'mtr');
  const cols = Math.max(...rows.map(r => r.children.length));
  const align = (n.getAttribute('columnalign') || '').split(/\s+/).filter(Boolean);
  const mcs = Array.from({ length: cols }, (_, i) => `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${align[i] || align.at(-1) || 'center'}"/></m:mcPr></m:mc>`).join('');
  return `<m:m><m:mPr><m:mcs>${mcs}</m:mcs></m:mPr>${rows.map(r => `<m:mr>${Array.from({ length: cols }, (_, i) => el('e', r.children[i] ? seq(kids(r.children[i])) : '')).join('')}</m:mr>`).join('')}</m:m>`;
}

function one(n) {
  const t = n.localName, c = kids(n), text = n.textContent;
  switch (t) {
    case 'mi': {
      const v = n.getAttribute('mathvariant');
      const sty = v === 'bold' ? '<m:sty m:val="b"/>' : v === 'bold-italic' ? '<m:sty m:val="bi"/>' : v === 'normal' || [...text].length > 1 ? plain : '';
      const scr = v === 'double-struck' ? '<m:scr m:val="double-struck"/>' : v === 'script' ? '<m:scr m:val="script"/>' : '';
      return mrun(text, scr + sty);
    }
    case 'mn': return mrun(text, n.getAttribute('mathvariant') === 'bold' ? '<m:sty m:val="b"/>' : plain);
    case 'mo': return text === '\u2061' || text === '\u2062' ? '' : mrun(text, plain);
    case 'mtext': return mrun(text, '<m:nor/>');
    case 'mspace': {
      const w = parseFloat(n.getAttribute('width')) || 0;
      return w <= 0 ? '' : mrun(w >= 1.5 ? '\u2003\u2003' : w >= 0.8 ? '\u2003' : w >= 0.25 ? '\u2005' : '\u2009', plain);
    }
    case 'msup': return `<m:sSup>${el('e', one(c[0]))}${el('sup', one(c[1]))}</m:sSup>`;
    case 'msub': return `<m:sSub>${el('e', one(c[0]))}${el('sub', one(c[1]))}</m:sSub>`;
    case 'msubsup': return `<m:sSubSup>${el('e', one(c[0]))}${el('sub', one(c[1]))}${el('sup', one(c[2]))}</m:sSubSup>`;
    case 'mfrac': {
      const noBar = parseFloat(n.getAttribute('linethickness')) === 0;
      return `<m:f>${noBar ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${el('num', one(c[0]))}${el('den', one(c[1]))}</m:f>`;
    }
    case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${el('e', seq(c))}</m:rad>`;
    case 'mroot': return `<m:rad>${el('deg', one(c[1]))}${el('e', one(c[0]))}</m:rad>`;
    case 'mover':
    case 'munder': {
      const over = t === 'mover';
      const mark = c[1].textContent.trim();
      if (c[1].localName === 'mo') {
        if (/^[‾_―¯]$/.test(mark)) return `<m:bar><m:barPr><m:pos m:val="${over ? 'top' : 'bot'}"/></m:barPr>${el('e', one(c[0]))}</m:bar>`;
        if (over && ACCENTS[mark]) return `<m:acc><m:accPr><m:chr m:val="${ACCENTS[mark]}"/></m:accPr>${el('e', one(c[0]))}</m:acc>`;
      }
      const tag = over ? 'limUpp' : 'limLow';
      return `<m:${tag}>${el('e', one(c[0]))}${el('lim', one(c[1]))}</m:${tag}>`;
    }
    case 'munderover': return `<m:limUpp>${el('e', `<m:limLow>${el('e', one(c[0]))}${el('lim', one(c[1]))}</m:limLow>`)}${el('lim', one(c[2]))}</m:limUpp>`;
    case 'mtable': return table(n);
    case 'menclose': return `<m:borderBox>${el('e', seq(c))}</m:borderBox>`;
    case 'mphantom': return `<m:phant><m:phantPr><m:show m:val="0"/></m:phantPr>${el('e', seq(c))}</m:phant>`;
    case 'annotation': return '';
    default: {
      const fence = x => x?.localName === 'mo' && x.getAttribute('fence') === 'true';
      if (c.length >= 2 && fence(c[0]) && fence(c.at(-1))) return fenced(c[0].textContent, c.at(-1).textContent, seq(c.slice(1, -1)));
      // \left\{ ... \right. has only one bracket.
      if (c.length === 2 && fence(c[0]) && c[1].localName === 'mtable') return fenced(c[0].textContent, '', one(c[1]));
      if (c.length === 2 && fence(c[1]) && c[0].localName === 'mtable') return fenced('', c[1].textContent, one(c[0]));
      return c.length ? seq(c) : text ? mrun(text) : '';
    }
  }
}

// Throws if the LaTeX is wrong, so the preview can point it out before anything is printed.
export function toOMML(tex, display) {
  const html = window.katex.renderToString(tex, { output: 'mathml', displayMode: display, throwOnError: true, strict: 'ignore' });
  const math = new DOMParser().parseFromString(html, 'text/html').querySelector('math');
  const root = math.querySelector('semantics')?.firstElementChild || math;
  const body = `<m:oMath>${one(root)}</m:oMath>`;
  return display ? `<m:oMathPara>${body}</m:oMathPara>` : body;
}

// ---------- document ----------
const run = (text, { b, size } = {}) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}${size ? `<w:sz w:val="${size * 2}"/>` : ''}</w:rPr>${String(text).split('\t').map(p => `<w:t xml:space="preserve">${esc(p)}</w:t>`).join('<w:tab/>')}</w:r>`;

function paragraph(p, images) {
  const props = `${p.keepNext ? '<w:keepNext/>' : ''}<w:keepLines/>` +
    (p.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="000000"/></w:pBdr>' : '') +
    (p.tabs?.length ? `<w:tabs>${p.tabs.map(([val, pos]) => `<w:tab w:val="${val}" w:pos="${pos}"/>`).join('')}</w:tabs>` : '') +
    `<w:spacing w:before="${p.before || 0}" w:after="${p.after ?? 60}"/>` +
    (p.indent ? `<w:ind w:left="${p.indent}"${p.hanging ? ` w:hanging="${p.hanging}"` : ''}/>` : '') +
    (p.align ? `<w:jc w:val="${p.align}"/>` : '');
  const body = p.parts.map(s => {
    if (s.math !== undefined) return toOMML(s.math, s.display);
    if (s.image) {
      const id = images.length + 1;
      images.push(s.image);
      const cx = Math.round(s.image.width * 9525), cy = Math.round(s.image.height * 9525);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Diagram ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    return run(s.text, s);
  }).join('');
  return `<w:p><w:pPr>${props}</w:pPr>${body}</w:p>`;
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const bytes = dataUrl => Uint8Array.from(atob(dataUrl.split(',')[1]), c => c.charCodeAt(0));

// paragraphs: [{ parts: [{text,b,size} | {math,display} | {image:{src,width,height}}], align, indent, ... }]
export function docxBlob(paragraphs, { watermark } = {}) {
  const images = [];
  const body = paragraphs.map(p => paragraph(p, images)).join('');
  const ext = s => (s.src.startsWith('data:image/png') ? 'png' : 'jpeg');
  const cx = watermark && watermark.width * 9525, cy = watermark && watermark.height * 9525;
  const header = watermark && `${XML}<w:hdr ${NS}><w:p><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/><wp:docPr id="1000" name="Watermark"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1000" name="watermark"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="wm"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:hdr>`;
  const files = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="footer" Type="${REL}/footer" Target="footer1.xml"/>${images.map((s, i) => `<Relationship Id="img${i + 1}" Type="${REL}/image" Target="media/image${i + 1}.${ext(s)}"/>`).join('')}</Relationships>`,
    'word/styles.xml': `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Times New Roman"/><w:sz w:val="23"/><w:szCs w:val="23"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'word/footer1.xml': `${XML}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`,
    'word/document.xml': `${XML}<w:document ${NS}><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  images.forEach((s, i) => (files[`word/media/image${i + 1}.${ext(s)}`] = bytes(s.src)));
  if (header) {
    files['word/header1.xml'] = header;
    files['word/_rels/header1.xml.rels'] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="wm" Type="${REL}/image" Target="media/watermark.png"/></Relationships>`;
    files['word/media/watermark.png'] = bytes(watermark.src);
    files['[Content_Types].xml'] = files['[Content_Types].xml'].replace('</Types>', '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>');
    files['word/_rels/document.xml.rels'] = files['word/_rels/document.xml.rels'].replace('</Relationships>', `<Relationship Id="header" Type="${REL}/header" Target="header1.xml"/></Relationships>`);
    files['word/document.xml'] = files['word/document.xml'].replace('<w:sectPr>', '<w:sectPr><w:headerReference w:type="default" r:id="header"/>');
  }
  return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// ---------- minimal zip writer (no compression) ----------
const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = data => (data.reduce((c, b) => TABLE[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let offset = 0;
  const record = fields => {
    const out = new Uint8Array(fields.reduce((s, [n]) => s + n, 0));
    const v = new DataView(out.buffer);
    let at = 0;
    for (const [n, value] of fields) { n === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true); at += n; }
    return out;
  };
  for (const [name, content] of Object.entries(files)) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const nm = enc.encode(name);
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, nm.length], [2, 0]];
    parts.push(record([[4, 0x04034b50], ...common]), nm, data);
    dir.push(record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), nm);
    offset += 30 + nm.length + data.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0);
  const count = Object.keys(files).length;
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0]]);
  const all = [...parts, ...dir, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  all.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
