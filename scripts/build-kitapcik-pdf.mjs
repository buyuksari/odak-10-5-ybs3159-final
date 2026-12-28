// İstem kitapçığı PDF'i: node scripts/build-kitapcik-pdf.mjs [çıktı.pdf]
// Kaynak yalnız docs/istem-kitapcigi.md dosyasıdır; metin elle tekrarlanmaz.
// Tarayıcı yolu ODAK_CHROME ile değiştirilebilir (Chrome, Edge veya Brave).
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = new URL('../', import.meta.url);
const source = new URL('docs/istem-kitapcigi.md', root);
const output = process.argv[2] ?? fileURLToPath(new URL('docs/Odak105_YBS3159_Istem_Kitapcigi.pdf', root));
const data = async (path, type) => `data:${type};base64,${(await readFile(new URL(path, root))).toString('base64')}`;

const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Satır içi Markdown: kod, kalın ve bağlantı. Kod parçalarının içi işlenmez. */
function inline(value) {
  return value.split(/(`[^`]*`)/).map((part) => (part.startsWith('`') && part.endsWith('`') && part.length > 1
    ? `<code>${escape(part.slice(1, -1))}</code>`
    : escape(part)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\][]*(?:\[[^\]]*\][^\][]*)*)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\[([^\]]+)\]\((?!https?:)[^)]+\)/g, '$1'))).join('')
    .replace(/<strong>\[(ORİJİNAL|YENİDEN YAZILDI)\]<\/strong>|\[(ORİJİNAL|YENİDEN YAZILDI)\]/g, (_, a, b) => {
      const label = a ?? b;
      return `<span class="etiket ${label === 'ORİJİNAL' ? 'orijinal' : 'yeniden'}">[${label}]</span>`;
    });
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

/** Kitapçıkta kullanılan Markdown alt kümesini HTML'e çevirir. */
function render(markdown, logo) {
  const lines = markdown.split('\n');
  const out = [];
  let i = 0;
  const startsBlock = (line) => /^(#{1,6} |~~~|> |- |\||<)/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (line === '<!-- sayfa -->') { out.push('<!--sayfa-->'); i += 1; continue; }
    if (line.startsWith('<p align')) { out.push(line.replace(/src="[^"]*logo\.png"/, `src="${logo}"`)); i += 1; continue; }
    if (line === '<div class="istem">') {
      const end = lines.indexOf('</div>', i);
      const body = lines.slice(i + 1, end).join('\n');
      out.push(`<div class="istem${body.length < 2200 ? ' kisa' : ''}">${render(body, logo)}</div>`);
      i = end + 1;
      continue;
    }
    if (line.startsWith('~~~')) {
      const end = lines.indexOf('~~~', i + 1);
      const body = lines.slice(i + 1, end).join('\n');
      out.push(`<pre class="${body.length < 1800 ? 'kisa' : ''}">${escape(body)}</pre>`);
      i = end + 1;
      continue;
    }
    const heading = line.match(/^(#{1,6}) (.*)$/);
    if (heading) { out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`); i += 1; continue; }
    if (line.startsWith('> ')) {
      const quote = [];
      while (lines[i]?.startsWith('> ')) quote.push(lines[i++].slice(2));
      out.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
      continue;
    }
    if (line.startsWith('- ')) {
      const items = [];
      while (lines[i]?.startsWith('- ')) items.push(`<li>${inline(lines[i++].slice(2))}</li>`);
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (line.startsWith('|')) {
      const rows = [];
      while (lines[i]?.startsWith('|')) rows.push(lines[i++]);
      const [head, , ...body] = rows;
      const names = cells(head);
      const kind = names[0] === 'No' ? 'icindekiler' : names[2] === 'Tarih' ? 'kunye' : '';
      const row = (value, tag) => `<tr>${cells(value).map((cell) => `<${tag}>${inline(cell)}</${tag}>`).join('')}</tr>`;
      out.push(`<table class="${kind}"><thead>${row(head, 'th')}</thead><tbody>${body.map((r) => row(r, 'td')).join('')}</tbody></table>`);
      continue;
    }
    const paragraph = [lines[i++]];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) paragraph.push(lines[i++]);
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  return out.join('\n');
}

/** Başlık, künye tablosu ve hemen altındaki not sayfa sonunda birbirinden kopmasın. */
const keepTogether = (html) => html
  .replace(
    /(<h3>.*?<\/h3>\n<table class="kunye">.*?<\/table>(?:\n<(?:blockquote|p)>.*?<\/(?:blockquote|p)>)?)/g,
    '<div class="bas">$1</div>',
  )
  // İstem sonundaki skill, kabul ve sonuç satırları da birlikte kalır.
  .replace(/(<p><strong>Kullanılan skill'ler:<\/strong>.*?<p><strong>Sonuç notu:<\/strong>.*?<\/p>)/gs, '<div class="kisa">$1</div>');

const markdown = await readFile(source, 'utf8');
const logo = await data('assets/images/logo.png', 'image/png');
const fraunces = await data('assets/fonts/fraunces.ttf', 'font/ttf');
const manrope = await data('assets/fonts/manrope.ttf', 'font/ttf');
const [cover, ...pages] = render(markdown, logo).split('<!--sayfa-->');

const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Odak 10,5 — CO-STAR İstem Kitapçığı</title><style>
@font-face{font-family:Fraunces;src:url(${fraunces});font-weight:100 900}
@font-face{font-family:Manrope;src:url(${manrope});font-weight:200 800}
@page{size:A4}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:9.6pt/1.55 Manrope,sans-serif;color:#333F4C;background:#fff;overflow-wrap:break-word}
h1,h2,h3,h4,h5{font-family:Fraunces,Georgia,serif;line-height:1.25;break-after:avoid;margin:0}
h1{color:#0F3D6E;font-size:26pt;font-weight:650}
h2{color:#0F3D6E;font-size:17pt;font-weight:650;padding-bottom:7px;border-bottom:1.5px solid #EE5406;margin:0 0 12px}
h3{color:#1F5A48;font-size:12.5pt;font-weight:650;margin:0 0 7px}
h4{color:#0F3D6E;font-size:11pt;margin:10px 0 4px}
h5{color:#1F5A48;font-size:10pt;margin:8px 0 3px}
p,ul,blockquote,table,pre{margin:0 0 8px}
p,li{orphans:3;widows:3}
ul{padding-left:17px}
li{margin-bottom:2px}
a{color:#0F3D6E;text-decoration:none}
code{font:8.4pt/1.4 ui-monospace,"DejaVu Sans Mono",monospace;background:#F4EFE2;border-radius:3px;padding:0 2px;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;font-size:8.6pt;line-height:1.4}
thead{display:table-header-group}
tr{break-inside:avoid}
th,td{border:1px solid #DDD5C0;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#0F3D6E;color:#fff;font-weight:700}
.kunye{table-layout:fixed}
.kunye th{background:#F4EFE2;color:#1F5A48}
.kunye th:nth-child(1){width:36%}
.icindekiler{font-size:8pt}
.icindekiler th:nth-child(1){width:8%}
.icindekiler th:nth-child(2){width:39%}
.icindekiler th:nth-child(3){width:26%}
.icindekiler th:nth-child(4){width:11%}
.icindekiler th:nth-child(5){width:16%}
.icindekiler .etiket{font-size:6.6pt;white-space:nowrap}
.etiket{display:inline-block;font-weight:800;font-size:8pt;border-radius:4px;padding:0 4px}
.orijinal{background:#1F5A48;color:#fff}
.yeniden{background:#FBF9F3;color:#1F5A48;border:1px solid #1F5A48}
blockquote{border-left:2.5px solid #EE5406;background:#FBF9F3;padding:6px 10px;font-size:8.6pt;break-inside:avoid}
.istem,pre{border:1px solid #DDD5C0;border-radius:6px;background:#FBF9F3;padding:10px 12px;margin:0 0 9px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.istem>:last-child{margin-bottom:0}
.istem table{background:#fff}
pre{font:8.7pt/1.5 Manrope,sans-serif;white-space:pre-wrap;orphans:3;widows:3}
.kisa,.bas{break-inside:avoid}
.bas{break-after:avoid;margin-top:14px}
p:has(+pre){break-after:avoid}
h2+.bas,h2+p+.bas{margin-top:0}
.sayfa{break-before:page}
.kapak{height:255mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.kapak img{width:92mm;height:auto;margin-bottom:8mm}
.kapak h1{margin-bottom:5mm;padding-bottom:6mm;border-bottom:2px solid #EE5406}
.kapak p{margin-bottom:4mm;font-size:11pt}
</style></head><body>
<section class="kapak">${cover}</section>
${pages.map((page) => `<section class="sayfa">${keepTogether(page)}</section>`).join('\n')}
</body></html>`;

const footer = `<style>@font-face{font-family:OdakAlt;src:url(${manrope})}</style>
<div style="width:100%;margin:0 16mm;padding-top:4px;border-top:1px solid #EE5406;display:flex;justify-content:space-between;font:7.5pt OdakAlt,sans-serif;color:#0F3D6E">
<span>Odak 10,5 · İstem Kitapçığı · YBS3159</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

const executablePath = [process.env.ODAK_CHROME, '/usr/bin/brave-browser', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((path) => path && existsSync(path));
if (!executablePath) throw new Error('Tarayıcı bulunamadı; ODAK_CHROME ile yolunu verin.');

const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: output, format: 'A4', printBackground: true, displayHeaderFooter: true, tagged: true, outline: true,
    headerTemplate: '<span></span>', footerTemplate: footer,
    margin: { top: '16mm', bottom: '20mm', left: '16mm', right: '16mm' },
  });
} finally {
  await browser.close();
}
console.log(output);
