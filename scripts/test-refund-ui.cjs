const fs = require("fs"), path = require("path"), Module = require("module");
const ROOT = path.join(process.env.HOME, "workspace/peiruman-mall");
const OUT = "/tmp/refund-ui-test"; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const ts = require(path.join(ROOT, "node_modules/typescript"));
function compile(rel, outRel) {
  let src = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^"use client";/m, "");
  src = src.replace(/@\/lib\//g, "./lib-").replace(/@\/components\//g, "./comp-")
           .replace(/from "\.\/AdminUI"/g, 'from "./stub-adminui"')
           .replace(/from "\.\/pixDiscount"/g, 'from "./lib-pixDiscount"');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } });
  fs.writeFileSync(path.join(OUT, outRel), outputText);
}
compile("src/lib/pixDiscount.ts", "lib-pixDiscount.js");
compile("src/lib/utils.ts", "lib-utils.js");
compile("src/lib/pipeline.ts", "lib-pipeline.js");
compile("src/lib/csv.ts", "lib-csv.js");
compile("src/lib/returns.ts", "lib-returns.js");
compile("src/components/RefundPanel.tsx", "comp-RefundPanel.js");
compile("src/components/OrderManager.tsx", "comp-OrderManager.js");
compile("src/components/InventoryUI.tsx", "comp-InventoryUI.js");
fs.writeFileSync(path.join(OUT, "comp-AdminUI.js"), "exports.callApi=async()=>global.__mockApi||{ok:true};\n");
fs.writeFileSync(path.join(OUT, "stub-adminui.js"), "exports.callApi=async()=>global.__mockApi||{ok:true};\n");
// stub next/navigation
const origLoad = Module._load;
Module._load = function (req, ...a) {
  if (req === "next/navigation") return { useRouter: () => ({ refresh() {}, push() {} }) };
  if (req === "react" || req === "react/jsx-runtime" || req === "react-dom/server")
    return origLoad.call(this, path.join(ROOT, "node_modules", req), ...a);
  return origLoad.call(this, req, ...a);
};
const React = require(path.join(ROOT, "node_modules/react"));
const { renderToString } = require(path.join(ROOT, "node_modules/react-dom/server"));
const OrderManager = require(path.join(OUT, "comp-OrderManager.js")).default;
const { ReturnActions } = require(path.join(OUT, "comp-InventoryUI.js"));
const RP = require(path.join(OUT, "comp-RefundPanel.js"));

let pass = 0, fail = 0; const lines = [];
const check = (name, cond) => { cond ? pass++ : fail++; lines.push(`${cond ? "✅" : "❌"} ${name}`); if (!cond) console.log("FAIL", name); };

const baseOrder = { id: "o1", code: "PMTEST1", status: "paid", paymentStatus: "paid", paymentMethod: "pix",
  customerName: "Cliente Teste", customerEmail: "c@teste.com", total: 41.26, subtotal: 26.9, freight: 14.9, discount: 0.54,
  createdAt: new Date().toISOString(), items: [{ id: "i1", qty: 1, name: "Meia Teste", unitPrice: 26.9 }],
  addressJson: "{}", invoices: [{ id: "inv1", status: "issued", number: "123" }], returns: [], trackingEvents: [] };
// OrderManager detail only renders when open (useState) — server render shows list row; panel tested via modal/badge + state mapping,
// and full detail HTML evidence assembled from the same components the panel uses.
function panelHtml(order) {
  const state = RP.refundStateOf({ refundId: order.refundId, status: order.refundStatus, markedRefunded: order.status === "refunded" });
  return renderToString(React.createElement("div", null,
    React.createElement(RP.RefundStatusBadge, { state, zh: true }),
    React.createElement(RP.RefundDetails, { zh: true, rows: [["Mercado Pago 退款ID", order.refundId || ""], ["原始状态", order.refundStatus || ""]] })));
}
// 1 mock MP 成功
let o = { ...baseOrder, status: "refunded", paymentStatus: "refunded", refundId: "MP123", refundStatus: "refunded", refundAmount: 41.26 };
let h = panelHtml(o);
check("成功: 三态=已退款到账", h.includes("已退款到账"));
check("成功: 退款ID只在折叠详情里", h.includes("<details") && h.indexOf("MP123") > h.indexOf("<details"));
// 2 mock MP 失败 -> 未退款 + 弹窗一句话失败 + 重试按钮
o = { ...baseOrder, refundStatus: "failed" };
h = panelHtml(o);
check("失败: 三态=未退款(不假成功)", h.includes("未退款") && !h.includes("已退款到账"));
h = renderToString(React.createElement(RP.RefundConfirmModal, { zh: true, amount: 41.26, busy: false,
  error: "Mercado Pago 退款失败，钱未退", destination: RP.refundDestinationText("pix", true),
  invoiceNote: "已开的发票会自动取消", onCancel() {}, onConfirm() {} }));
check("失败弹窗: 一句话原因+钱还没退可重试", h.includes("钱还没退，可以再点一次重试"));
check("弹窗: 退多少钱/退到哪/发票自动取消", h.includes("41,26") && h.includes("原路退回客户的 Pix 账户") && h.includes("已开的发票会自动取消"));
check("弹窗: 大确认按钮+先不退", h.includes("确认退款") && h.includes("先不退"));
// 3 mock MP 处理中
o = { ...baseOrder, refundId: "MP124", refundStatus: "pending" };
h = panelHtml(o);
check("处理中: 三态=退款中(不标到账)", h.includes("退款中") && !h.includes("已退款到账"));
h = renderToString(React.createElement(RP.RefundConfirmModal, { zh: true, amount: 41.26, busy: true,
  destination: RP.refundDestinationText("card", true), invoiceNote: "这单没开发票，不用管", onCancel() {}, onConfirm() {} }));
check("处理中弹窗: 按钮显示退款中+信用卡去向", h.includes("退款中") && h.includes("信用卡"));
// 4 补退: 本地已标记已退款但无MP退款ID -> 未退款 + ReturnActions/订单大按钮文案
o = { ...baseOrder, status: "refunded", paymentStatus: "refunded", refundId: null, refundStatus: null };
check("补退: 假标记识别为未退款", RP.refundStateOf({ refundId: o.refundId, status: o.refundStatus, markedRefunded: true }) === "none");
const ret = { id: "r1", code: "RT1", status: "refunded", returnType: "refund_only", reasonCode: "outro",
  refundAmount: 41.26, refundMethod: "original", resolution: null, mpRefundId: null, mpRefundStatus: null,
  customerEmail: "c@teste.com", itemsJson: "[]", commissionEstimate: 0, order: { paymentMethod: "pix" } };
h = renderToString(React.createElement(ReturnActions, { r: ret }));
check("补退(售后): 大按钮「退款给客户」+钱还没退警告", h.includes("退款给客户") && h.includes("钱还没退到客户"));
check("补退(售后): 无旧复杂文案", !h.includes("补退到 Mercado Pago") && !h.includes("MP退款ID"));
const retDone = { ...ret, mpRefundId: "MP999", mpRefundStatus: "refunded" };
h = renderToString(React.createElement(ReturnActions, { r: retDone }));
check("售后已到账: 显示已退款到账、无退款按钮", h.includes("已退款到账") && !h.includes("退款给客户"));
// 5 订单列表渲染冒烟(组件可渲染、无旧文案)
h = renderToString(React.createElement(OrderManager, { orders: [baseOrder], zh: true }));
check("订单管理组件渲染正常", h.includes("PMTEST1"));
// evidence html
const evidence = `<!doctype html><meta charset="utf-8"><title>退款界面测试证据</title>
<h1>退款界面本地测试证据（mock）</h1><pre>${lines.join("\n")}</pre>
<h2>成功态</h2>${panelHtml({ ...baseOrder, refundId: "MP123", refundStatus: "refunded" })}
<h2>失败弹窗</h2>${renderToString(React.createElement(RP.RefundConfirmModal, { zh: true, amount: 41.26, busy: false, error: "Mercado Pago 退款失败，钱未退", destination: RP.refundDestinationText("pix", true), invoiceNote: "已开的发票会自动取消", onCancel() {}, onConfirm() {} }))}
<h2>处理中</h2>${panelHtml({ ...baseOrder, refundId: "MP124", refundStatus: "pending" })}
<h2>补退(售后)</h2>${renderToString(React.createElement(ReturnActions, { r: ret }))}`;
fs.writeFileSync(path.join(ROOT, "REFUND-UI-EVIDENCE.html"), evidence);
console.log(lines.join("\n")); console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
