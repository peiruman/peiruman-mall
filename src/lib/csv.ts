// CSV 单元格转义（共用）：引号转义 + 公式注入防护。
// trimStart 后以 = + - @ 开头（或原文以 \t \r 开头）的单元格加单引号前缀，
// 防止 Excel/Sheets 把顾客/代理填写的文本当公式执行；纯数字（含负数）不加。
export function csvCell(v: any): string {
  let s = String(v ?? "");
  const t = s.trimStart();
  const dangerous = /^[=+\-@]/.test(t) || /^[\t\r]/.test(s);
  if (dangerous && !/^[+-]?\d+(\.\d+)?$/.test(t)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
export function csvText(rows: any[][], sep = ";"): string {
  return "\uFEFF" + rows.map(r => r.map(csvCell).join(sep)).join("\r\n");
}
