// 类目属性模板（Shopee 式动态属性）+ 运费模板
// 模板存 AttributeTemplate 表，后台可维护；无记录时用内置默认（袜子类/通用）
import { db } from "./db";

export type AttrField = {
  key: string; labelPt: string; labelZh: string;
  type: "select" | "multi" | "text" | "number";
  required?: boolean; max?: number; // multi 最多选几个
  options?: { pt: string; zh: string }[];
};
export type AttrTemplate = { categorySlug: string; namePt: string; nameZh: string; fields: AttrField[] };

const opt = (pairs: [string, string][]) => pairs.map(([pt, zh]) => ({ pt, zh }));

// 类目属性模板：通用字段，商家可在发布页可视化增删属性与选项，不局限品类
export const SOCKS_TEMPLATE: AttrTemplate = {
  categorySlug: "calcados-meias", namePt: "Atributos de meias", nameZh: "袜子属性",
  fields: [
    { key: "brand", labelPt: "Marca", labelZh: "品牌", type: "select", required: true,
      options: opt([["PEIRUMAN", "PEIRUMAN"], ["Sem marca", "无品牌"], ["Outra", "其他"]]) },
    { key: "packType", labelPt: "Tipo de pacote (Pack Type)", labelZh: "包装类型 Pack Type", type: "select",
      options: opt([["Pacote fechado", "整包"], ["Unitário", "单双"], ["Kit promocional", "促销套装"], ["Caixa presente", "礼盒"]]) },
    { key: "origin", labelPt: "País de origem", labelZh: "产地 Country of Origin", type: "select",
      options: opt([["Brasil", "巴西"], ["China", "中国"], ["Outro", "其他"]]) },
    { key: "material", labelPt: "Material", labelZh: "材质 Material", type: "multi", max: 5,
      options: opt([["Algodão", "棉"], ["Poliéster", "聚酯纤维"], ["Elastano", "氨纶"], ["Poliamida", "锦纶"], ["Lã", "羊毛"], ["Microfibra", "超细纤维"]]) },
    { key: "socksLength", labelPt: "Comprimento (Socks Length)", labelZh: "袜长 Socks Length", type: "select",
      options: opt([["Cano curto", "短筒"], ["Cano médio", "中筒"], ["Cano longo", "长筒"], ["Over knee", "过膝"], ["Invisível", "隐形袜"]]) },
    { key: "socksType", labelPt: "Tipo (Socks Type)", labelZh: "袜型 Socks Type", type: "select",
      options: opt([["Casual", "休闲"], ["Esportiva", "运动"], ["Social", "商务"]]) },
    { key: "packQty", labelPt: "Quantidade da embalagem", labelZh: "包装数量", type: "number" },
    { key: "packSize", labelPt: "Tamanho do pacote (Pack Size)", labelZh: "包装尺寸 Pack Size", type: "text" },
    { key: "custom", labelPt: "Produto personalizado", labelZh: "是否定制 Custom Product", type: "select",
      options: opt([["Não", "否"], ["Sim", "是"]]) },
    { key: "model", labelPt: "Modelo", labelZh: "型号 Model（自由填写）", type: "text" },
  ],
};

export const GENERIC_TEMPLATE: AttrTemplate = {
  categorySlug: "generic", namePt: "Atributos gerais", nameZh: "通用属性",
  fields: [
    { key: "brand", labelPt: "Marca", labelZh: "品牌", type: "select", required: true,
      options: opt([["PEIRUMAN", "PEIRUMAN"], ["Sem marca", "无品牌"], ["Outra", "其他"]]) },
    { key: "origin", labelPt: "País de origem", labelZh: "产地", type: "select",
      options: opt([["Brasil", "巴西"], ["China", "中国"], ["Outro", "其他"]]) },
    { key: "material", labelPt: "Material", labelZh: "材质", type: "multi", max: 5,
      options: opt([["Algodão", "棉"], ["Poliéster", "聚酯纤维"], ["Plástico", "塑料"], ["Metal", "金属"], ["Madeira", "木质"], ["Vidro", "玻璃"]]) },
    { key: "warranty", labelPt: "Garantia", labelZh: "保修", type: "select",
      options: opt([["Sem garantia", "无保修"], ["30 dias", "30天"], ["90 dias", "90天"], ["1 ano", "1年"]]) },
    { key: "custom", labelPt: "Produto personalizado", labelZh: "是否定制", type: "select",
      options: opt([["Não", "否"], ["Sim", "是"]]) },
  ],
};


const brandField: AttrField = { key: "brand", labelPt: "Marca", labelZh: "品牌", type: "select", required: true,
  options: opt([["PEIRUMAN", "PEIRUMAN"], ["Sem marca", "无品牌"], ["Outra", "其他"]]) };
const originField: AttrField = { key: "origin", labelPt: "País de origem", labelZh: "产地", type: "select",
  options: opt([["Brasil", "巴西"], ["China", "中国"], ["Outro", "其他"]]) };
const warrantyField: AttrField = { key: "warranty", labelPt: "Garantia", labelZh: "保修", type: "select",
  options: opt([["Sem garantia", "无保修"], ["30 dias", "30天"], ["90 dias", "90天"], ["1 ano", "1年"]]) };
const customField: AttrField = { key: "custom", labelPt: "Produto personalizado", labelZh: "是否定制", type: "select",
  options: opt([["Não", "否"], ["Sim", "是"]]) };
const fabricField: AttrField = { key: "material", labelPt: "Material", labelZh: "材质", type: "multi", max: 5,
  options: opt([["Algodão", "棉"], ["Poliéster", "聚酯纤维"], ["Elastano", "氨纶"], ["Poliamida", "锦纶"], ["Viscose", "粘胶纤维"], ["Microfibra", "超细纤维"], ["Renda", "蕾丝"]]) };

// 以下模板只是字段名/选项词表，商家按实物填写，不代表任何具体产品事实
export const MODA_TEMPLATE: AttrTemplate = {
  categorySlug: "vestuario-calcados", namePt: "Atributos de vestuário e calçados", nameZh: "服饰鞋帽属性",
  fields: [brandField, fabricField,
    { key: "style", labelPt: "Estilo", labelZh: "风格", type: "select",
      options: opt([["Casual", "休闲"], ["Social", "通勤/正装"], ["Esportivo", "运动"], ["Festa", "派对/礼服"], ["Básico", "基础款"]]) },
    { key: "season", labelPt: "Estação", labelZh: "季节", type: "select",
      options: opt([["Verão", "夏季"], ["Inverno", "冬季"], ["Meia-estação", "春秋"], ["Todas as estações", "四季"]]) },
    { key: "fit", labelPt: "Modelagem", labelZh: "版型", type: "select",
      options: opt([["Justa", "修身"], ["Reta", "直筒"], ["Solta", "宽松"], ["Oversized", "Oversized"]]) },
    { key: "sleeve", labelPt: "Manga", labelZh: "袖型", type: "select",
      options: opt([["Sem manga", "无袖"], ["Manga curta", "短袖"], ["Manga longa", "长袖"], ["Não se aplica", "不适用"]]) },
    originField, customField],
};
export const LINGERIE_TEMPLATE: AttrTemplate = {
  categorySlug: "lingerie", namePt: "Atributos de lingerie", nameZh: "内衣内裤属性",
  fields: [brandField, fabricField,
    { key: "lingerieType", labelPt: "Tipo", labelZh: "类型", type: "select",
      options: opt([["Calcinha", "内裤"], ["Sutiã", "文胸"], ["Conjunto", "套装"], ["Body", "连体衣"], ["Cueca", "男士内裤"], ["Pijama", "睡衣"]]) },
    { key: "padding", labelPt: "Bojo", labelZh: "罩杯/胸垫", type: "select",
      options: opt([["Com bojo", "有胸垫"], ["Sem bojo", "无胸垫"], ["Não se aplica", "不适用"]]) },
    { key: "sizeRange", labelPt: "Grade de tamanhos", labelZh: "尺码范围", type: "text" },
    { key: "packQty", labelPt: "Quantidade da embalagem", labelZh: "包装数量", type: "number" },
    originField, customField],
};
export const TECH_TEMPLATE: AttrTemplate = {
  categorySlug: "tecnologia", namePt: "Atributos de tecnologia", nameZh: "电子数码属性",
  fields: [brandField,
    { key: "model", labelPt: "Modelo", labelZh: "型号", type: "text" },
    { key: "connectivity", labelPt: "Conectividade", labelZh: "连接方式", type: "multi", max: 5,
      options: opt([["Bluetooth", "蓝牙"], ["Wi-Fi", "Wi-Fi"], ["USB-C", "USB-C"], ["USB", "USB"], ["Com fio", "有线"], ["Sem fio", "无线"]]) },
    { key: "battery", labelPt: "Bateria / autonomia", labelZh: "电池/续航", type: "text" },
    { key: "voltage", labelPt: "Voltagem", labelZh: "电压", type: "select",
      options: opt([["Bivolt", "宽电压"], ["110V", "110V"], ["220V", "220V"], ["USB / bateria", "USB/电池"], ["Não se aplica", "不适用"]]) },
    warrantyField, originField],
};
export const OUTDOOR_TEMPLATE: AttrTemplate = {
  categorySlug: "outdoor", namePt: "Atributos outdoor", nameZh: "运动户外属性",
  fields: [brandField,
    { key: "material", labelPt: "Material", labelZh: "材质", type: "multi", max: 5,
      options: opt([["Poliéster", "聚酯纤维"], ["Nylon", "尼龙"], ["Alumínio", "铝合金"], ["Aço inox", "不锈钢"], ["Plástico", "塑料"], ["Borracha", "橡胶"]]) },
    { key: "use", labelPt: "Uso indicado", labelZh: "适用场景", type: "multi", max: 5,
      options: opt([["Trilha", "徒步"], ["Camping", "露营"], ["Viagem", "旅行"], ["Pesca", "钓鱼"], ["Esporte", "运动"], ["Dia a dia", "日常"]]) },
    { key: "waterproof", labelPt: "Impermeável", labelZh: "是否防水", type: "select",
      options: opt([["Sim", "是"], ["Não", "否"], ["Resistente a respingos", "防泼水"]]) },
    { key: "capacity", labelPt: "Capacidade / volume", labelZh: "容量/体积", type: "text" },
    warrantyField, originField],
};
export const BELEZA_TEMPLATE: AttrTemplate = {
  categorySlug: "beleza", namePt: "Atributos de beleza", nameZh: "美妆个护属性",
  fields: [brandField,
    { key: "beautyType", labelPt: "Tipo", labelZh: "类型", type: "select",
      options: opt([["Skincare", "护肤"], ["Maquiagem", "彩妆"], ["Cabelos", "头发护理"], ["Corpo e banho", "身体洗护"], ["Perfume", "香水"], ["Unhas", "美甲"]]) },
    { key: "skinType", labelPt: "Tipo de pele / cabelo", labelZh: "适用肤质/发质", type: "multi", max: 5,
      options: opt([["Todos os tipos", "所有类型"], ["Pele seca", "干性"], ["Pele oleosa", "油性"], ["Pele mista", "混合性"], ["Pele sensível", "敏感肌"]]) },
    { key: "volume", labelPt: "Volume / peso líquido", labelZh: "容量/净含量", type: "text" },
    { key: "shade", labelPt: "Tom / cor", labelZh: "色号/颜色", type: "text" },
    { key: "validity", labelPt: "Validade", labelZh: "保质期", type: "text" },
    originField],
};
export const CASA_TEMPLATE: AttrTemplate = {
  categorySlug: "casa", namePt: "Atributos de casa", nameZh: "家居生活属性",
  fields: [brandField,
    { key: "material", labelPt: "Material", labelZh: "材质", type: "multi", max: 5,
      options: opt([["Plástico", "塑料"], ["Metal", "金属"], ["Madeira", "木质"], ["Vidro", "玻璃"], ["Cerâmica", "陶瓷"], ["Tecido", "织物"], ["Silicone", "硅胶"]]) },
    { key: "room", labelPt: "Ambiente", labelZh: "适用空间", type: "multi", max: 5,
      options: opt([["Cozinha", "厨房"], ["Quarto", "卧室"], ["Banheiro", "浴室"], ["Sala", "客厅"], ["Escritório", "办公室"], ["Área externa", "户外区域"]]) },
    { key: "dimensions", labelPt: "Dimensões", labelZh: "尺寸", type: "text" },
    { key: "packQty", labelPt: "Quantidade da embalagem", labelZh: "包装数量", type: "number" },
    warrantyField, originField],
};

export const DEFAULT_TEMPLATES: AttrTemplate[] = [SOCKS_TEMPLATE, MODA_TEMPLATE, LINGERIE_TEMPLATE,
  TECH_TEMPLATE, OUTDOOR_TEMPLATE, BELEZA_TEMPLATE, CASA_TEMPLATE, GENERIC_TEMPLATE];

// 按类目 slug 取模板：子级类目回退父级 slug，再回退 generic；DB 记录优先于内置默认
export async function getAttrTemplates(): Promise<Record<string, AttrTemplate>> {
  const map: Record<string, AttrTemplate> = {};
  for (const t of DEFAULT_TEMPLATES) map[t.categorySlug] = t;
  try {
    const rows = await db.attributeTemplate.findMany();
    for (const r of rows) {
      try { map[r.categorySlug] = { categorySlug: r.categorySlug, namePt: r.namePt, nameZh: r.nameZh, fields: JSON.parse(r.fieldsJson || "[]") }; } catch {}
    }
  } catch {}
  return map;
}
export function templateFor(map: Record<string, AttrTemplate>, categorySlug?: string | null, parentSlug?: string | null): AttrTemplate {
  return (categorySlug && map[categorySlug]) || (parentSlug && map[parentSlug]) || map["generic"] || GENERIC_TEMPLATE;
}

// 运费模板（发布页物流区选择；真实运费仍按 CEP 区域估算/物流对接）
export const FREIGHT_TEMPLATES = [
  { key: "correios-pac", pt: "Correios PAC (econômico)", zh: "Correios PAC 经济" },
  { key: "correios-sedex", pt: "Correios SEDEX (expresso)", zh: "Correios SEDEX 快递" },
  { key: "jadlog", pt: "Jadlog", zh: "Jadlog 物流" },
  { key: "loggi", pt: "Loggi (entrega rápida)", zh: "Loggi 快速配送" },
  { key: "frete-gratis", pt: "Frete grátis (loja paga)", zh: "包邮（商家承担）" },
  { key: "retirada", pt: "Retirada na loja", zh: "到店自提" },
];
