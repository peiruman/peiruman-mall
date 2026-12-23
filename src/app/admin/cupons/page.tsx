import { db } from "@/lib/db";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminCoupons() {
  await requirePermission("marketing"); // 服务端权限守卫：无 marketing 权限不查数据、跳回看板
  const coupons = await db.coupon.findMany({ orderBy: { code: "asc" } });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">优惠券 / 活动</h1>
      <SimpleForm title="新增优惠券" action="coupon.save" fields={[
        { key: "code", label: "券码（如 BEMVINDO10）" }, { key: "type", label: "类型", type: "select", options: ["percent", "fixed"] },
        { key: "value", label: "面值（percent=百分比）", type: "number", step: "0.01" }, { key: "minOrder", label: "最低消费", type: "number", step: "0.01" }]} />
      {coupons.map(c => (
        <div key={c.id} className="border rounded-2xl p-4 bg-white text-sm flex items-center gap-3">
          <span className="flex-1"><b>{c.code}</b> · {c.type === "percent" ? `${c.value}%` : `R$ ${c.value}`} · 满 R$ {c.minOrder} · 已用 {c.usedCount}{c.usageLimit ? `/${c.usageLimit}` : ""} · {c.status === "approved" ? (c.active ? "启用" : "停用") : `审核状态 ${c.status}（代理券在营销活动总控审核）`}</span>
          <ActionBtn body={{ action: "coupon.delete", id: c.id }} label="删除" confirmText="确认删除？" />
        </div>))}
    </div>
  );
}
