import { escapeHtml } from '../common/html';

/** Every user value goes through escapeHtml before it enters the HTML. */
export function layout(
  title: string,
  body: string,
  link?: { url: string; label: string },
) {
  const button = link
    ? `<p><a href="${escapeHtml(link.url)}" style="display:inline-block;padding:10px 16px;background-color:#ffa200;background-image:linear-gradient(180deg,#fbe925 0%,#ffa200 100%);color:#233d80;font-weight:bold;text-decoration:none;border-radius:999px">${escapeHtml(link.label)}</a></p>`
    : '';
  return `<!DOCTYPE html>
<html><body style="font-family:'Work Sans',Arial,sans-serif;background:#f4f7fa;padding:24px">
  <div style="max-width:560px;margin:auto;background:#fff;border-radius:8px;padding:24px">
    <h2 style="margin-top:0;color:#233d80">PinjamRuang</h2>
    <h3>${escapeHtml(title)}</h3>
    ${body}
    ${button}
    <p style="color:#888;font-size:12px">This is an automatic message from PinjamRuang.</p>
  </div>
</body></html>`;
}

/** A small key/value table, e.g. the details of a booking. */
export function details(rows: [string, string | number | null | undefined][]) {
  const tr = rows
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#555">${escapeHtml(k)}</td><td style="padding:4px 0"><b>${escapeHtml(String(v))}</b></td></tr>`,
    )
    .join('');
  return `<table style="border-collapse:collapse">${tr}</table>`;
}

export function paragraph(text: string) {
  return `<p>${escapeHtml(text)}</p>`;
}
