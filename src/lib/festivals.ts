// 巴西节日大促模板库：按巴西规则自动算当年日期，一键创建活动/券/首页横幅/推广文案
export interface FestivalTemplate {
  key: string; namePt: string; nameZh: string; emoji: string;
  play: "full_reduction" | "flash"; threshold: number; discount: number; // 满减:门槛/减额；秒杀:折扣率
  couponPercent: number; leadDays: number; // 提前几天开始预热
  bannerPt: string; bannerZh: string; copyPt: string; copyZh: string;
}
export const FESTIVALS: FestivalTemplate[] = [
  { key: "carnaval", namePt: "Carnaval", nameZh: "狂欢节", emoji: "🎭", play: "flash", threshold: 0, discount: 0.2, couponPercent: 10, leadDays: 7,
    bannerPt: "🎭 Carnaval PEIRUMAN: até 20% OFF + 10% no Pix!", bannerZh: "🎭 狂欢节大促：直降20% + Pix再9折！",
    copyPt: "Carnaval chegou! Aproveite até 20% OFF na PEIRUMAN, Pix com mais 10% OFF. Corre que é só no feriado!", copyZh: "狂欢节来了！PEIRUMAN 直降20%，Pix再9折，假期限定手慢无！" },
  { key: "consumidor", namePt: "Dia do Consumidor (15/03)", nameZh: "消费者日 3.15", emoji: "🛍️", play: "full_reduction", threshold: 150, discount: 30, couponPercent: 15, leadDays: 5,
    bannerPt: "🛍️ Semana do Consumidor: R$30 OFF acima de R$150!", bannerZh: "🛍️ 消费者周：满150减30！",
    copyPt: "Semana do Consumidor PEIRUMAN: cupom de 15% + R$30 OFF acima de R$150. Só até 15/03!", copyZh: "消费者周：15%券+满150减30，3月15日截止！" },
  { key: "pascoa", namePt: "Páscoa", nameZh: "复活节", emoji: "🐰", play: "full_reduction", threshold: 120, discount: 20, couponPercent: 10, leadDays: 10,
    bannerPt: "🐰 Páscoa PEIRUMAN: presentes com R$20 OFF!", bannerZh: "🐰 复活节：礼物满120减20！",
    copyPt: "Páscoa é tempo de presentear: R$20 OFF acima de R$120 na PEIRUMAN!", copyZh: "复活节送礼季：满120减20，快给家人挑礼物！" },
  { key: "maes", namePt: "Dia das Mães", nameZh: "母亲节（5月第二周日）", emoji: "💐", play: "full_reduction", threshold: 150, discount: 35, couponPercent: 15, leadDays: 14,
    bannerPt: "💐 Dia das Mães: R$35 OFF para presentear quem você ama!", bannerZh: "💐 母亲节：满150减35，送给最爱的她！",
    copyPt: "Dia das Mães PEIRUMAN: R$35 OFF acima de R$150 + cupom 15%. Entrega garantida pedindo cedo!", copyZh: "母亲节满150减35+15%券，提前下单保证送达！" },
  { key: "namorados", namePt: "Dia dos Namorados (12/06)", nameZh: "情人节 6.12", emoji: "💝", play: "flash", threshold: 0, discount: 0.15, couponPercent: 10, leadDays: 10,
    bannerPt: "💝 Dia dos Namorados: 15% OFF em presentes!", bannerZh: "💝 情人节：礼物直降15%！",
    copyPt: "12/06 Dia dos Namorados: 15% OFF + Pix 10% OFF. Surpreenda quem você ama!", copyZh: "6.12情人节直降15%+Pix9折，给她一个惊喜！" },
  { key: "meioano", namePt: "Liquidação de Meio de Ano", nameZh: "年中大促", emoji: "🔥", play: "flash", threshold: 0, discount: 0.3, couponPercent: 10, leadDays: 0,
    bannerPt: "🔥 Liquidação de Meio de Ano: até 30% OFF!", bannerZh: "🔥 年中清仓：最高直降30%！",
    copyPt: "Meio de ano, preço de liquidação: até 30% OFF na PEIRUMAN. Estoque limitado!", copyZh: "年中清仓最高直降30%，库存有限！" },
  { key: "pais", namePt: "Dia dos Pais", nameZh: "父亲节（8月第二周日）", emoji: "👔", play: "full_reduction", threshold: 150, discount: 35, couponPercent: 15, leadDays: 14,
    bannerPt: "👔 Dia dos Pais: R$35 OFF acima de R$150!", bannerZh: "👔 父亲节：满150减35！",
    copyPt: "Dia dos Pais PEIRUMAN: R$35 OFF + cupom 15% para presentear seu pai!", copyZh: "父亲节满150减35+15%券，送爸爸一份心意！" },
  { key: "criancas", namePt: "Dia das Crianças (12/10)", nameZh: "儿童节 10.12", emoji: "🧸", play: "full_reduction", threshold: 100, discount: 20, couponPercent: 10, leadDays: 12,
    bannerPt: "🧸 Dia das Crianças: R$20 OFF acima de R$100!", bannerZh: "🧸 儿童节：满100减20！",
    copyPt: "Dia das Crianças: R$20 OFF acima de R$100. Alegria garantida!", copyZh: "儿童节满100减20，给孩子一份快乐！" },
  { key: "1111", namePt: "11.11", nameZh: "双11", emoji: "⚡", play: "flash", threshold: 0, discount: 0.25, couponPercent: 11, leadDays: 3,
    bannerPt: "⚡ 11.11 PEIRUMAN: 25% OFF + cupom 11%!", bannerZh: "⚡ 双11：直降25%+11%券！",
    copyPt: "11.11 chegou: 25% OFF + cupom 11% + Pix 10% OFF. Um dia só!", copyZh: "双11直降25%+11%券+Pix9折，只有一天！" },
  { key: "blackfriday", namePt: "Black Friday", nameZh: "黑五（11月第四周五）", emoji: "🖤", play: "flash", threshold: 0, discount: 0.4, couponPercent: 15, leadDays: 7,
    bannerPt: "🖤 BLACK FRIDAY PEIRUMAN: até 40% OFF + 10% no Pix!", bannerZh: "🖤 黑五大促：最高直降40% + Pix再9折！",
    copyPt: "BLACK FRIDAY PEIRUMAN: até 40% OFF, cupom 15% e Pix com mais 10% OFF. O menor preço do ano, corre!", copyZh: "黑五全场最高直降40%+15%券+Pix9折，全年最低价，手慢无！" },
  { key: "natal", namePt: "Natal", nameZh: "圣诞节", emoji: "🎄", play: "full_reduction", threshold: 200, discount: 50, couponPercent: 15, leadDays: 24,
    bannerPt: "🎄 Natal PEIRUMAN: R$50 OFF acima de R$200!", bannerZh: "🎄 圣诞大促：满200减50！",
    copyPt: "Natal PEIRUMAN: R$50 OFF acima de R$200 + cupom 15%. Presentes para toda a família!", copyZh: "圣诞满200减50+15%券，全家礼物一站购齐！" },
  { key: "fimano", namePt: "Liquidação de Fim de Ano", nameZh: "年末大促", emoji: "🎆", play: "flash", threshold: 0, discount: 0.35, couponPercent: 10, leadDays: 0,
    bannerPt: "🎆 Fim de Ano: até 35% OFF para fechar o ano!", bannerZh: "🎆 年末清仓：最高直降35%！",
    copyPt: "Liquidação de fim de ano: até 35% OFF. Última chance do ano!", copyZh: "年末清仓最高直降35%，今年最后机会！" },
];
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
function nthWeekday(y: number, m: number, weekday: number, n: number) {
  const first = d(y, m, 1); const offset = (weekday - first.getDay() + 7) % 7;
  return d(y, m, 1 + offset + (n - 1) * 7);
}
export function easterSunday(y: number) { // Computus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, dd = Math.floor(b / 4), e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - dd - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return d(y, month, day);
}
// 节日当天（巴西规则）
export function festivalDate(key: string, year: number): Date {
  switch (key) {
    case "carnaval": return new Date(easterSunday(year).getTime() - 47 * 864e5); // 狂欢节周二
    case "consumidor": return d(year, 3, 15);
    case "pascoa": return easterSunday(year);
    case "maes": return nthWeekday(year, 5, 0, 2);
    case "namorados": return d(year, 6, 12);
    case "meioano": return d(year, 6, 30);
    case "pais": return nthWeekday(year, 8, 0, 2);
    case "criancas": return d(year, 10, 12);
    case "1111": return d(year, 11, 11);
    case "blackfriday": return new Date(nthWeekday(year, 11, 4, 4).getTime() + 864e5); // 感恩节次日周五
    case "natal": return d(year, 12, 25);
    case "fimano": return d(year, 12, 31);
    default: return d(year, 1, 1);
  }
}
export function festivalPeriod(t: FestivalTemplate, year: number) {
  const day = festivalDate(t.key, year);
  const start = new Date(day.getTime() - t.leadDays * 864e5); start.setHours(0, 0, 0, 0);
  const end = new Date(day.getTime() + 864e5 - 1000); // 节日当天23:59:59
  if (t.key === "meioano") { const s = d(year, 6, 20); return { day, start: s, end }; }
  if (t.key === "fimano") { const s = d(year, 12, 26); return { day, start: s, end }; }
  if (t.key === "carnaval") { const s = new Date(day.getTime() - 3 * 864e5 - t.leadDays * 864e5); return { day, start: s, end }; }
  return { day, start, end };
}
export const festivalByKey = (key: string) => FESTIVALS.find(f => f.key === key);
