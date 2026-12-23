import { db } from "@/lib/db";
import RestoreCart from "@/components/RestoreCart";
export const dynamic = "force-dynamic";
// 弃购挽回链接：恢复购物车进结账
export default async function RecoverPage({ params }: any) {
  const cart = await db.abandonedCart.findUnique({ where: { token: params.token } });
  if (!cart || cart.status === "recovered" || cart.status === "expired")
    return <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <h1 className="text-2xl font-black">Link expirado / 链接已失效</h1>
      <a href="/produtos" className="inline-block mt-5 bg-brand text-white font-bold px-7 py-3 rounded-full">Ver produtos / 去逛产品</a></div>;
  return <RestoreCart items={JSON.parse(cart.itemsJson || "[]")} token={cart.token} kind="abandoned"
    prefill={{ name: cart.name, email: cart.email, phone: cart.phone }} />;
}
