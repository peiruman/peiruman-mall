import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptSettingValue, encryptField, decryptField, sensitivePair, sensitiveWhere, plainSensitive, normalizeSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
import { round2, subMoney } from "@/lib/money";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { checkPrice, levelCost, logPrice, logOp } from "@/lib/pricing";
import { variantFloor } from "@/lib/inventory";
import { canAgentOperate, identityLockMessage, faceLockMessage, isFacePassed, validateDocument, validateDomain, validateIdentityImage, validateIdentityFile } from "@/lib/identity";
import { verifyFaceWithProvider } from "@/lib/face";
import { isTemplateId } from "@/lib/templates";
import { guardCompliance } from "@/lib/compliance";
import { validatePromotion } from "@/lib/promotionValidate";
import { isSafeExternalUrl } from "@/lib/safeUrl";
import { ruleSettings, promoteMatureCommissions } from "@/lib/rules";
import { paidGate, aiQuotaGate, planSettings, FREE_TEMPLATE_IDS, hasPaidBenefits } from "@/lib/agentPlan";
import { paymentConfig } from "@/lib/payment";
import { remindAbandonedCart } from "@/lib/growth";

// 代理后台接口：价格管理权 / 营销权力 / CRM / 店铺装修 / 财务
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "agent" || !user.agentProfile)
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  if (user.mustChangePassword) // 审核通过后未改密：代理接口全部锁定，先去改密
    return NextResponse.json({ error: "Troque sua senha para continuar / 请先修改密码再使用代理后台", code: "MUST_CHANGE_PASSWORD", redirect: "/conta/trocar-senha" }, { status: 403 });
  const agent = user.agentProfile;
  const b = await req.json();
  const needApproved = () => ["frozen", "banned"].includes(agent.penaltyStatus)
    ? NextResponse.json({ error: "Acesso de revendedor suspenso / 代理权限已暂停，请联系客服", code: "SUSPENDED" }, { status: 403 })
    : canAgentOperate(agent) ? null
    : NextResponse.json({ error: agent.identityStatus !== "approved" ? identityLockMessage : !isFacePassed(agent) ? faceLockMessage : "Conta aguardando aprovação / 账号审核中", code: agent.identityStatus !== "approved" ? "IDENTITY_REQUIRED" : "FACE_REQUIRED" }, { status: 403 });
  try {
    switch (b.action) {
      case "application.draft": { // 五步申请草稿（非证件字段），续填；未提交时状态=草稿
        const step = Math.min(5, Math.max(1, parseInt(b.step || 1)));
        const draft = { documentType: ["cpf", "cnpj"].includes(b.draft?.documentType) ? b.draft.documentType : undefined,
          document: String(b.draft?.document || "").replace(/\D/g, "").slice(0, 14) || undefined };
        await db.agentProfile.update({ where: { id: agent.id }, data: {
          applicationDraftJson: JSON.stringify(draft), applicationStep: step, draftUpdatedAt: new Date(),
          ...(agent.identityStatus === "unsubmitted" ? { identityStatus: "draft" } : {}) } });
        return NextResponse.json({ ok: true, step }); }
      case "listing.add": {
        const r = needApproved(); if (r) return r;
        const p = await db.product.findUnique({ where: { id: b.productId } });
        if (!p) return NextResponse.json({ error: "Produto não encontrado" }, { status: 404 });
        const sellPrice = b.sellPrice ? parseFloat(b.sellPrice) : p.price;
        const chk = checkPrice(p, agent.level, sellPrice);
        if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 });
        const old = await db.agentProduct.findUnique({ where: { agentId_productId: { agentId: agent.id, productId: p.id } } });
        await db.agentProduct.upsert({
          where: { agentId_productId: { agentId: agent.id, productId: p.id } },
          update: { sellPrice, active: true }, create: { agentId: agent.id, productId: p.id, sellPrice } });
        if (old) await logPrice(agent.id, p.id, old.sellPrice, sellPrice);
        await logOp(user, "agent.listing.add", `${p.slug} R$ ${sellPrice.toFixed(2)}`);
        // 按 SKU 铺货：自动生成各 SKU 售价（按铺货价比例，不低于 SKU 限价；已有自定价保留）
        for (const v of await db.productVariant.findMany({ where: { productId: p.id, active: true } })) {
          const price = Math.max(variantFloor(v, agent.level), Math.round(v.price * (sellPrice / p.price) * 100) / 100);
          await db.agentVariantPrice.upsert({ where: { agentId_variantId: { agentId: agent.id, variantId: v.id } },
            update: {}, create: { agentId: agent.id, variantId: v.id, sellPrice: price } });
        }
        break;
      }
      case "listing.bulk": {
        const r = needApproved(); if (r) return r;
        for (const pid of b.productIds || []) {
          const p = await db.product.findUnique({ where: { id: pid } });
          if (!p) continue;
          const old = await db.agentProduct.findUnique({ where: { agentId_productId: { agentId: agent.id, productId: pid } } });
          const want = old?.sellPrice ?? p.price;
          const chk = checkPrice(p, agent.level, want);
          const sellPrice = chk.ok ? want : chk.floor; // 低于当前限价/供货价：抬到限价，不带病激活
          await db.agentProduct.upsert({ where: { agentId_productId: { agentId: agent.id, productId: pid } },
            update: { active: true, sellPrice }, create: { agentId: agent.id, productId: pid, sellPrice } });
          if (old && sellPrice !== old.sellPrice) await logPrice(agent.id, p.id, old.sellPrice, sellPrice, "bulk_floor");
        }
        await logOp(user, "agent.listing.bulk", `${(b.productIds || []).length} produtos`);
        break;
      }
      case "listing.update": {
        if (b.active) { const r = needApproved(); if (r) return r; }
        const l = await db.agentProduct.findFirst({ where: { id: b.id, agentId: agent.id }, include: { product: true } });
        if (!l) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
        const data: any = {};
        if (b.sellPrice !== undefined && b.sellPrice !== "") {
          const price = parseFloat(b.sellPrice);
          const chk = checkPrice(l.product, agent.level, price);
          if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 });
          data.sellPrice = price; await logPrice(agent.id, l.productId, l.sellPrice, price, "manual");
        }
        if (b.active !== undefined) data.active = !!b.active;
        if (b.pinned !== undefined) data.pinned = !!b.pinned;
        if (b.sort !== undefined) data.sort = parseInt(b.sort || 0);
        await db.agentProduct.update({ where: { id: l.id }, data });
        break;
      }
      case "listing.promo": { // 限时折扣价
        const r = needApproved(); if (r) return r;
        const l = await db.agentProduct.findFirst({ where: { id: b.id, agentId: agent.id }, include: { product: true } });
        if (!l) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
        if (b.clear) { await db.agentProduct.update({ where: { id: l.id }, data: { promoPrice: null, promoStart: null, promoEnd: null } }); break; }
        const price = parseFloat(b.promoPrice);
        const chk = checkPrice(l.product, agent.level, price);
        if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 });
        if (price >= l.sellPrice) return NextResponse.json({ error: "Preço promocional deve ser menor que o atual / 折扣价须低于售价" }, { status: 400 });
        await db.agentProduct.update({ where: { id: l.id }, data: { promoPrice: price,
          promoStart: b.promoStart ? new Date(b.promoStart) : new Date(), promoEnd: b.promoEnd ? new Date(b.promoEnd) : null } });
        await logPrice(agent.id, l.productId, l.sellPrice, price, "promo");
        break;
      }
      case "listing.bulkPrice": { // 批量改价：加价比例 / 零售折扣，限价自动跳过
        const r = needApproved(); if (r) return r;
        const mode = b.mode || "markup_cost";
        const pct = parseFloat(b.percent || 0);
        const ids: string[] = b.ids || [];
        const listings = await db.agentProduct.findMany({
          where: { agentId: agent.id, ...(ids.length ? { id: { in: ids } } : {}) }, include: { product: true } });
        let changed = 0, skipped = 0;
        for (const l of listings) {
          const cost = levelCost(l.product, agent.level);
          let price = mode === "markup_cost" ? cost * (1 + pct / 100)
            : mode === "discount_retail" ? l.product.price * (1 - pct / 100)
            : l.product.price * (1 + pct / 100);
          price = Math.round(price * 100) / 100;
          if (!checkPrice(l.product, agent.level, price).ok) { skipped++; continue; }
          await db.agentProduct.update({ where: { id: l.id }, data: { sellPrice: price } });
          await logPrice(agent.id, l.productId, l.sellPrice, price, "bulk_markup");
          changed++;
        }
        await logOp(user, "agent.bulkPrice", `${mode} ${pct}% changed=${changed} skipped=${skipped}`);
        return NextResponse.json({ ok: true, changed, skipped });
      }

      case "variantPrice.save": { // 代理按 SKU 自定售价/启停（限价校验）
        const r = needApproved(); if (r) return r;
        const v = await db.productVariant.findUnique({ where: { id: b.variantId }, include: { product: true } });
        if (!v) return NextResponse.json({ error: "SKU não encontrado" }, { status: 404 });
        const listed = await db.agentProduct.findUnique({ where: { agentId_productId: { agentId: agent.id, productId: v.productId } } });
        if (!listed || !listed.active) return NextResponse.json({ error: "Adicione o produto à loja primeiro / 请先铺货该商品" }, { status: 400 });
        const price = b.sellPrice !== undefined && b.sellPrice !== "" ? parseFloat(b.sellPrice) : v.price;
        const floor = variantFloor(v, agent.level);
        if (!price || price < floor - 0.001)
          return NextResponse.json({ error: `Abaixo do preço mínimo do SKU: R$ ${floor.toFixed(2)} / 低于该SKU限价 R$ ${floor.toFixed(2)}` }, { status: 400 });
        const row = await db.agentVariantPrice.upsert({ where: { agentId_variantId: { agentId: agent.id, variantId: v.id } },
          update: { sellPrice: price, active: b.active !== undefined ? !!b.active : undefined },
          create: { agentId: agent.id, variantId: v.id, sellPrice: price, active: b.active !== false } });
        return NextResponse.json({ ok: true, variantPrice: row });
      }
      case "studio.save": { // 素材工作室：专属封面/图集(≤9)/视频/标题卖点（违规检测，商家审核开关）
        const r = needApproved(); if (r) return r;
        const l = await db.agentProduct.findFirst({ where: { id: b.id, agentId: agent.id }, include: { product: true } });
        if (!l) return NextResponse.json({ error: "Não encontrado / 请先铺货该商品" }, { status: 404 });
        const guard = await guardCompliance({ texts: [b.customTitlePt, b.customTitleZh, b.customDescPt, b.customDescZh],
          scene: "studio", actorRole: "agent", actorName: agent.storeName, agentSlug: agent.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const images = (Array.isArray(b.customImages) ? b.customImages : []).filter(Boolean).slice(0, 9);
        const review = await db.siteSetting.findUnique({ where: { key: "agentMaterialReview" } });
        const updated = await db.agentProduct.update({ where: { id: l.id }, data: {
          customTitlePt: b.customTitlePt || null, customTitleZh: b.customTitleZh || null,
          customDescPt: b.customDescPt || null, customDescZh: b.customDescZh || null,
          customCover: b.customCover || null, customImagesJson: JSON.stringify(images),
          customVideoUrl: b.customVideoUrl || null,
          materialStatus: review?.value === "1" ? "pending" : "approved", materialRejectReason: null } });
        await logOp(user, "agent.studio.save", l.product.slug);
        return NextResponse.json({ ok: true, listing: updated, pendingReview: updated.materialStatus === "pending" });
      }
      case "studio.aiVideo": { // AI 在线生成专属视频
        { const q = await aiQuotaGate(agent); if (q) return NextResponse.json({ error: q, code: "PLAN_QUOTA" }, { status: 403 }); }
        const r = needApproved(); if (r) return r;
        const l = await db.agentProduct.findFirst({ where: { id: b.id, agentId: agent.id }, include: { product: true } });
        if (!l) return NextResponse.json({ error: "Não encontrado / 请先铺货该商品" }, { status: 404 });
        const style = ["vendas", "cena", "unboxing", "festival"].includes(b.style) ? b.style : "vendas";
        const durationSec = [15, 30, 60].includes(parseInt(b.durationSec)) ? parseInt(b.durationSec) : 30;
        const scriptPt = String(b.scriptPt || "").slice(0, 500);
        const guard = await guardCompliance({ texts: [scriptPt], scene: "ai-video", actorRole: "agent", actorName: agent.storeName, agentSlug: agent.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const settings = Object.fromEntries((await db.siteSetting.findMany({
          where: { key: { in: ["aiVideoEndpoint", "aiVideoApiKey"] } } })).map(x => [x.key, decryptSettingValue(x.key, x.value)]));
        const endpoint = settings.aiVideoEndpoint || process.env.AI_VIDEO_ENDPOINT || "";
        const apiKey = settings.aiVideoApiKey || process.env.AI_VIDEO_API_KEY || "";
        const configured = !!(endpoint && apiKey && isSafeExternalUrl(endpoint));
        const job = await db.aiVideoJob.create({ data: { agentId: agent.id, listingId: l.id, productId: l.productId,
          style, scriptPt, durationSec, status: "processing", demo: !configured, provider: configured ? "api" : "demo" } });
        if (configured) {
          try {
            const res = await fetch(endpoint, { method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
              body: JSON.stringify({ product: l.product.namePt, title: l.customTitlePt || l.product.namePt,
                image: l.customCover || l.product.imageUrl, style, scriptPt, durationSec,
                prompt: `Vídeo curto de venda 9:16 (${style}), português brasileiro: ${scriptPt}` }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(`AI vídeo ${res.status}`);
            if (d.videoUrl) {
              await db.aiVideoJob.update({ where: { id: job.id }, data: { status: "done", videoUrl: d.videoUrl } });
              const review = await db.siteSetting.findUnique({ where: { key: "agentMaterialReview" } });
              await db.agentProduct.update({ where: { id: l.id }, data: { customVideoUrl: d.videoUrl,
                materialStatus: review?.value === "1" ? "pending" : "approved", materialRejectReason: null } });
            }
          } catch (e: any) {
            await db.aiVideoJob.update({ where: { id: job.id }, data: { status: "failed", error: e.message } });
            return NextResponse.json({ ok: false, jobId: job.id, error: e.message }, { status: 502 });
          }
        }
        await logOp(user, "agent.studio.aiVideo", `${l.product.slug} style=${style} ${durationSec}s demo=${!configured}`);
        const fresh = await db.aiVideoJob.findUnique({ where: { id: job.id } });
        return NextResponse.json({ ok: true, jobId: job.id, status: fresh?.status, demo: !configured, videoUrl: fresh?.videoUrl || null,
          message: configured ? "AI 视频生成任务已提交" : "演示生成中（AI 服务未配置：商家后台系统设置填 aiVideoEndpoint/aiVideoApiKey 或 .env AI_VIDEO_* 后为真实生成）" });
      }
      case "studio.aiVideoStatus": { // 生成任务状态轮询；演示任务约6秒完成并绑定专属版（走商家审核开关）
        const job = await db.aiVideoJob.findFirst({ where: { id: b.jobId, agentId: agent.id } });
        if (!job) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
        if (job.demo && job.status === "processing" && Date.now() - job.createdAt.getTime() > 6000) {
          const l = await db.agentProduct.findFirst({ where: { id: job.listingId, agentId: agent.id }, include: { product: true } });
          const videoUrl = l?.product.videoUrl || "/videos/meia-listrada-punho.mp4";
          await db.aiVideoJob.update({ where: { id: job.id }, data: { status: "done", videoUrl } });
          if (l) { const review = await db.siteSetting.findUnique({ where: { key: "agentMaterialReview" } });
            await db.agentProduct.update({ where: { id: l.id }, data: { customVideoUrl: videoUrl,
              materialStatus: review?.value === "1" ? "pending" : "approved", materialRejectReason: null } }); }
          return NextResponse.json({ ok: true, status: "done", demo: true, videoUrl,
            message: "演示生成完成（示例视频，已绑定你的专属版；配置 AI 服务后生成真实专属视频）" });
        }
        return NextResponse.json({ ok: true, status: job.status, demo: job.demo, videoUrl: job.videoUrl, error: job.error });
      }
      case "studio.aiImage": { // AI 作图入口
        { const q = await aiQuotaGate(agent); if (q) return NextResponse.json({ error: q, code: "PLAN_QUOTA" }, { status: 403 }); }
        const r = needApproved(); if (r) return r;
        const settings = Object.fromEntries((await db.siteSetting.findMany({
          where: { key: { in: ["aiImageEndpoint", "aiImageApiKey"] } } })).map(x => [x.key, decryptSettingValue(x.key, x.value)]));
        const endpoint = settings.aiImageEndpoint || process.env.AI_IMAGE_ENDPOINT || "";
        const apiKey = settings.aiImageApiKey || process.env.AI_IMAGE_API_KEY || "";
        if (!endpoint || !apiKey || !isSafeExternalUrl(endpoint)) return NextResponse.json({ ok: true, demo: true,
          message: "AI 作图 API 未配置（系统设置填 aiImageEndpoint/aiImageApiKey 或 .env AI_IMAGE_*）。可上传自己的封面或从素材库选图。" });
        const res = await fetch(endpoint, { method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ prompt: b.prompt || "Foto de produto para e-commerce brasileiro, fundo limpo", productId: b.productId }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) return NextResponse.json({ error: `AI imagem ${res.status}` }, { status: 502 });
        return NextResponse.json({ ok: true, demo: false, imageUrl: d.imageUrl || d.url || null }); }
      case "notification.read": // 退货等通知已读
        await db.notification.updateMany({ where: { agentId: agent.id }, data: { read: true } }); break;
      case "listing.remove":
        await db.agentProduct.deleteMany({ where: { id: b.id, agentId: agent.id } }); break;
      case "store.update": { // 分阶段：未实名可保存装修草稿（店铺不公开）；改 Pix 收款键须已开通+登录密码二次验证+商家审核
        const currentPixPlain = plainSensitive(agent.pixKey, SENSITIVE_CONTEXTS.agentPixKey);
        const pixChangedEarly = b.pixKey !== undefined
          && normalizeSensitive(b.pixKey, SENSITIVE_CONTEXTS.agentPixKey) !== normalizeSensitive(currentPixPlain, SENSITIVE_CONTEXTS.agentPixKey);
        if (pixChangedEarly) {
          const r = needApproved(); if (r) return r;
          if (!b.currentPassword || !verifyPassword(String(b.currentPassword), user.passwordHash))
            return NextResponse.json({ error: "Confirme sua senha para trocar a chave Pix / 修改提现 Pix 键须输入登录密码二次验证", code: "PASSWORD_REQUIRED" }, { status: 403 });
        }
        const guard = await guardCompliance({ texts: [b.storeName, b.announcementPt, b.announcementZh], scene: "store",
          actorRole: "agent", actorName: agent.storeName, agentSlug: agent.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        // 付费版全模板：开关开启且免费版只能用前3套
        if (b.template && isTemplateId(b.template) && !FREE_TEMPLATE_IDS.includes(b.template)) {
          const g = await paidGate(agent, "Todos os temas da loja", "全部店铺模板");
          if (g) return NextResponse.json({ error: g, code: "PLAN_REQUIRED" }, { status: 403 });
        }
        // Pix 收款键变更须商家审核：新键进 pending，审核前提现仍用旧键
        const pixChanged = pixChangedEarly;
        const pendingPair = sensitivePair(b.pixKey, SENSITIVE_CONTEXTS.agentPixKey);
        await db.agentProfile.update({ where: { id: agent.id }, data: {
          storeName: b.storeName || agent.storeName, template: isTemplateId(b.template) ? b.template : agent.template,
          avatarUrl: b.avatarUrl ?? agent.avatarUrl,
          ...(pixChanged ? { pendingPixKey: pendingPair.cipher, pendingPixKeyBlindIndex: pendingPair.blindIndex, pixKeyStatus: "pending", pixKeyRejectReason: null } : {}),
          announcementPt: b.announcementPt ?? agent.announcementPt, announcementZh: b.announcementZh ?? agent.announcementZh,
          whatsapp: b.whatsapp ?? agent.whatsapp } }); break; }
      case "section.save": { // 装修草稿：未实名可保存，公开店铺仍由实名门禁控制
        const d = b.data || {};
        const guard = await guardCompliance({ texts: [d.titlePt, d.titleZh, d.contentPt, d.contentZh], scene: "store",
          actorRole: "agent", actorName: agent.storeName, agentSlug: agent.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const data = { type: d.type || "text", titlePt: d.titlePt || "", titleZh: d.titleZh || "",
          contentPt: d.contentPt || "", contentZh: d.contentZh || "", imageUrl: d.imageUrl || null,
          linkUrl: d.linkUrl || null, sort: parseInt(d.sort || 0), visible: d.visible !== false && d.visible !== "false" };
        if (d.id) await db.agentStoreSection.updateMany({ where: { id: d.id, agentId: agent.id }, data });
        else await db.agentStoreSection.create({ data: { ...data, agentId: agent.id } });
        break;
      }
      case "section.delete": await db.agentStoreSection.deleteMany({ where: { id: b.id, agentId: agent.id } }); break;
      case "section.reorder":
        for (let i = 0; i < (b.ids || []).length; i++)
          await db.agentStoreSection.updateMany({ where: { id: b.ids[i], agentId: agent.id }, data: { sort: i } });
        break;
      case "coupon.save": { // 代理自建优惠券（付费版功能，开关关时放行）
        { const g = await paidGate(agent, "Cupons próprios", "自建优惠券"); if (g) return NextResponse.json({ error: g, code: "PLAN_REQUIRED" }, { status: 403 }); }
        const r = needApproved(); if (r) return r;
        const d = b.data || {};
        const code = String(d.code || "").trim().toUpperCase();
        if (!code) return NextResponse.json({ error: "Informe o código / 请填写券码" }, { status: 400 });
        const data = { code, type: d.type || "percent", value: parseFloat(d.value || 0),
          minOrder: parseFloat(d.minOrder || 0), active: d.active !== false && d.active !== "false",
          startsAt: d.startsAt ? new Date(d.startsAt) : null, expiresAt: d.expiresAt ? new Date(d.expiresAt) : null,
          usageLimit: d.usageLimit ? parseInt(d.usageLimit) : null };
        if (data.value <= 0 || (data.type === "percent" && data.value > 100)) return NextResponse.json({ error: "Valor inválido / 面额无效" }, { status: 400 });
        if (d.id) {
          const old = await db.coupon.findFirst({ where: { id: d.id, agentId: agent.id } });
          if (!old) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
          await db.coupon.update({ where: { id: d.id }, data: { ...data, status: "pending" } }); // 编辑后重新审核，防审核后改大额
        } else {
          if (await db.coupon.findUnique({ where: { code } }))
            return NextResponse.json({ error: "Código já existe / 券码已被占用" }, { status: 400 });
          const auto = await db.siteSetting.findUnique({ where: { key: "agentCouponAutoApprove" } });
          await db.coupon.create({ data: { ...data, agentId: agent.id, status: auto?.value === "1" ? "approved" : "pending" } });
        }
        await logOp(user, "agent.coupon.save", code);
        break;
      }
      case "coupon.delete": await db.coupon.deleteMany({ where: { id: b.id, agentId: agent.id } }); break;
      case "promotion.save": { // 满减 / 秒杀 / 套装（付费版功能）
        { const g = await paidGate(agent, "Promoções próprias", "自建促销活动"); if (g) return NextResponse.json({ error: g, code: "PLAN_REQUIRED" }, { status: 403 }); }
        const r = needApproved(); if (r) return r;
        const d = b.data || {};
        const guard = await guardCompliance({ texts: [d.titlePt, d.titleZh], scene: "promotion",
          actorRole: "agent", actorName: agent.storeName, agentSlug: agent.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const promoErr = validatePromotion(d);
        if (promoErr) return NextResponse.json({ error: promoErr }, { status: 400 });
        const data = { type: d.type || "full_reduction", titlePt: d.titlePt || "", titleZh: d.titleZh || "",
          threshold: parseFloat(d.threshold || 0), discount: parseFloat(d.discount || 0),
          bundlePrice: d.bundlePrice ? parseFloat(d.bundlePrice) : null,
          productIdsJson: JSON.stringify(d.productIds || String(d.productIds || "").split(",").map((s: string) => s.trim()).filter(Boolean)),
          startsAt: d.startsAt ? new Date(d.startsAt) : null, endsAt: d.endsAt ? new Date(d.endsAt) : null };
        if (d.id) await db.promotion.updateMany({ where: { id: d.id, agentId: agent.id }, data: { ...data, status: "pending" } }); // 编辑重新审核
        else {
          const auto = await db.siteSetting.findUnique({ where: { key: "agentPromoAutoApprove" } });
          await db.promotion.create({ data: { ...data, agentId: agent.id, status: auto?.value === "1" ? "approved" : "pending" } });
        }
        await logOp(user, "agent.promotion.save", `${data.type} ${data.titlePt}`);
        break;
      }
      case "promotion.delete": await db.promotion.deleteMany({ where: { id: b.id, agentId: agent.id } }); break;
      case "customer.save": { const r = needApproved(); if (r) return r; // CRM
        const d = b.data || {};
        const data = { name: d.name || "", email: String(d.email || "").trim().toLowerCase(), phone: d.phone || null,
          tagsJson: JSON.stringify(String(d.tags || "").split(",").map((s: string) => s.trim()).filter(Boolean)),
          note: d.note || "", nextFollowUpAt: d.nextFollowUpAt ? new Date(d.nextFollowUpAt) : null };
        if (!data.email) return NextResponse.json({ error: "E-mail obrigatório / 邮箱必填" }, { status: 400 });
        if (d.id) await db.agentCustomer.updateMany({ where: { id: d.id, agentId: agent.id }, data });
        else await db.agentCustomer.upsert({ where: { agentId_email: { agentId: agent.id, email: data.email } },
          update: data, create: { ...data, agentId: agent.id } });
        break;
      }
      case "customer.delete": await db.agentCustomer.deleteMany({ where: { id: b.id, agentId: agent.id } }); break;
      case "withdrawal.request": {
        const r = needApproved(); if (r) return r;
        await promoteMatureCommissions(); // 签收+7天到期佣金先放行
        const rules = await ruleSettings();
        const amount = round2(parseFloat(b.amount));
        const agentPixPlain = plainSensitive(agent.pixKey, SENSITIVE_CONTEXTS.agentPixKey);
        if (!agentPixPlain)
          return NextResponse.json({ error: "Cadastre e aguarde aprovação da chave Pix / 请先设置 Pix 收款键并等商家审核通过" }, { status: 400 });
        if (b.pixKey && normalizeSensitive(b.pixKey, SENSITIVE_CONTEXTS.agentPixKey) !== normalizeSensitive(agentPixPlain, SENSITIVE_CONTEXTS.agentPixKey))
          return NextResponse.json({ error: "Chave Pix diferente da aprovada / 提现只能用已审核的 Pix 键，改键请在店铺设置提交审核" }, { status: 400 });
        if (!amount || amount <= 0)
          return NextResponse.json({ error: "Valor inválido / 提现金额无效" }, { status: 400 });
        if (amount < rules.withdrawMin)
          return NextResponse.json({ error: `Saque mínimo R$ ${rules.withdrawMin.toFixed(2)} / 提现最低 R$ ${rules.withdrawMin.toFixed(2)}` }, { status: 400 });
        // 事务内重算可提现并创建：可提现 = available 佣金 - 在途提现（pending+approved），
        // SQLite 事务串行化防并发双提；24h 限额同样事务内复查。
        try {
          await db.$transaction(async (tx) => {
            const available = await tx.commission.aggregate({ where: { agentId: agent.id, status: "available" }, _sum: { amount: true } });
            const inFlight = await tx.withdrawal.aggregate({ where: { agentId: agent.id, status: { in: ["pending", "approved"] } }, _sum: { amount: true } });
            const balance = subMoney(available._sum.amount || 0, inFlight._sum.amount || 0);
            if (amount > balance) throw new Error(`INSUFFICIENT:${balance.toFixed(2)}`);
            const since = new Date(Date.now() - 24 * 3600e3);
            const last24 = await tx.withdrawal.aggregate({ where: { agentId: agent.id, createdAt: { gte: since }, status: { in: ["pending", "approved", "paid"] } }, _sum: { amount: true } });
            if ((last24._sum.amount || 0) + amount > rules.withdrawDailyLimit)
              throw new Error(`DAILY_LIMIT:${(last24._sum.amount || 0).toFixed(2)}`);
            const withdrawalPixPair = sensitivePair(agentPixPlain, SENSITIVE_CONTEXTS.withdrawalPixKey);
            await tx.withdrawal.create({ data: { agentId: agent.id, amount,
              pixKey: withdrawalPixPair.cipher!, pixKeyBlindIndex: withdrawalPixPair.blindIndex } });
          });
        } catch (e: any) {
          const msg = String(e?.message || "");
          if (msg.startsWith("INSUFFICIENT:"))
            return NextResponse.json({ error: `Saldo insuficiente. Disponível: R$ ${msg.slice(13)} / 可提现余额不足（已扣在途提现；佣金签收+${rules.commissionWaitDays}天后放行）` }, { status: 400 });
          if (msg.startsWith("DAILY_LIMIT:"))
            return NextResponse.json({ error: `Limite de 24h: R$ ${rules.withdrawDailyLimit.toFixed(2)} (já solicitado R$ ${msg.slice(12)}) / 24小时提现上限 R$ ${rules.withdrawDailyLimit.toFixed(2)}` }, { status: 400 });
          throw e;
        }
        await logOp(user, "agent.withdrawal.request", `R$ ${amount.toFixed(2)}`);
        break;
      }
      case "agreement.accept": { // 代理协议确认留档（新版本发布后重新确认）
        const rules = await ruleSettings();
        await db.agentProfile.update({ where: { id: agent.id }, data: { agreementVersion: rules.agreementVersion, agreementAcceptedAt: new Date() } });
        await logOp(user, "agent.agreement.accept", rules.agreementVersion);
        return NextResponse.json({ ok: true, agreementVersion: rules.agreementVersion }); }
      case "identity.submit": {
        const doc = validateDocument(b.documentType, b.document);
        if (!doc.ok) return NextResponse.json({ error: doc.error }, { status: 400 });
        const image = validateIdentityImage(b.identityImageData);
        if (!image.ok) return NextResponse.json({ error: image.error }, { status: 400 });
        const back = validateIdentityImage(b.identityBackData);
        if (!back.ok) return NextResponse.json({ error: doc.type === "cnpj" ? "Envie o verso do documento do representante legal / 请上传法人证件反面" : "Envie o verso do documento / 请上传证件反面" }, { status: 400 });
        let cartao: any = null, contrato: any = null;
        if (doc.type === "cnpj") {
          cartao = validateIdentityFile(b.cartaoCnpjData, true);
          if (!cartao.ok) return NextResponse.json({ error: "Envie o Cartão CNPJ / 请上传 Cartão CNPJ（公司注册卡）" }, { status: 400 });
          contrato = validateIdentityFile(b.contratoSocialData, true);
          if (!contrato.ok) return NextResponse.json({ error: "Envie o Contrato Social / 请上传 Contrato Social（公司章程）" }, { status: 400 });
        }
        const duplicate = await db.agentProfile.findFirst({ where: { ...sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument), NOT: { id: agent.id } } });
        if (duplicate) return NextResponse.json({ error: "CPF/CNPJ já cadastrado / 该 CPF/CNPJ 已被其他代理使用" }, { status: 400 });
        const identityDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.agentDocument);
        await db.agentProfile.update({ where: { id: agent.id }, data: {
          document: identityDocPair.cipher, documentBlindIndex: identityDocPair.blindIndex, documentType: doc.type, identityStatus: "pending",
          identityRejectReason: null, identitySubmittedAt: new Date(), identityReviewedAt: null,
          applicationDraftJson: null, applicationStep: 5, draftUpdatedAt: null } });
        // 证件图片 AES-GCM 加密落库（AAD 绑定代理+字段），审核查看时透明解密
        const encDoc = (field: string, v: any) => v ? encryptField(String(v), `identity:${agent.id}:${field}`) : null;
        const docData = { fileName: String(b.identityImageName || "documento").slice(0, 120), mimeType: image.mimeType!,
          imageData: encDoc("imageData", b.identityImageData)!,
          backData: encDoc("backData", b.identityBackData), backMime: back.mimeType!,
          cartaoCnpjData: doc.type === "cnpj" ? encDoc("cartaoCnpjData", b.cartaoCnpjData) : null, cartaoCnpjMime: cartao?.mimeType || null,
          contratoSocialData: doc.type === "cnpj" ? encDoc("contratoSocialData", b.contratoSocialData) : null, contratoSocialMime: contrato?.mimeType || null };
        await db.identityDocument.upsert({ where: { agentId: agent.id }, update: docData, create: { agentId: agent.id, ...docData } });
        await logOp(user, "agent.identity.submit", doc.type || "");
        break;
      }
      case "domain.submit": {
        const r = needApproved(); if (r) return r;
        { const g = await paidGate(agent, "Domínio próprio", "绑定自有域名"); if (g) return NextResponse.json({ error: g, code: "PLAN_REQUIRED" }, { status: 403 }); }
        const checked = validateDomain(b.domain);
        if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
        const taken = await db.agentProfile.findFirst({ where: { customDomain: checked.domain, NOT: { id: agent.id } } });
        if (taken) return NextResponse.json({ error: "Domínio já vinculado a outra loja / 该域名已被其他代理绑定" }, { status: 400 });
        await db.agentProfile.update({ where: { id: agent.id }, data: {
          customDomain: checked.domain, domainStatus: "pending", sslStatus: "pending",
          domainRejectReason: null, domainRequestedAt: new Date(), domainReviewedAt: null } });
        await logOp(user, "agent.domain.submit", checked.domain);
        return NextResponse.json({ ok: true, domain: checked.domain, domainStatus: "pending", sslStatus: "pending" });
      }
      case "domain.remove":
        await db.agentProfile.update({ where: { id: agent.id }, data: {
          customDomain: null, domainStatus: "none", sslStatus: "none", domainRejectReason: null } });
        await logOp(user, "agent.domain.remove", agent.customDomain || "");
        break;
      case "channel.save": { const r = needApproved(); if (r) return r;
        const channel = String(b.channel || "").toLowerCase();
        if (!["whatsapp", "instagram", "facebook", "tiktok", "google"].includes(channel))
          return NextResponse.json({ error: "Canal inválido / 渠道无效" }, { status: 400 });
        const accountName = String(b.accountName || "").trim().slice(0, 120);
        const accountUrl = String(b.accountUrl || "").trim().slice(0, 500);
        if (!accountName && !accountUrl) return NextResponse.json({ error: "Informe conta ou link / 请填写账号或主页链接" }, { status: 400 });
        if (accountUrl && !/^https:\/\//i.test(accountUrl)) return NextResponse.json({ error: "Link deve começar com https:// / 主页链接需以 https:// 开头" }, { status: 400 });
        await db.agentChannel.upsert({ where: { agentId_channel: { agentId: agent.id, channel } },
          update: { accountName, accountUrl, status: "bound" },
          create: { agentId: agent.id, channel, accountName, accountUrl, status: "bound" } });
        break;
      }
      case "channel.delete":
        await db.agentChannel.deleteMany({ where: { agentId: agent.id, channel: String(b.channel || "") } }); break;
      case "task.toggle": {
        const taskKey = String(b.taskKey || "").slice(0, 80);
        const taskDate = String(b.taskDate || new Date().toISOString().slice(0, 10)).slice(0, 20);
        if (!taskKey) return NextResponse.json({ error: "Tarefa inválida" }, { status: 400 });
        const old = await db.agentTaskProgress.findUnique({ where: { agentId_taskKey_taskDate: { agentId: agent.id, taskKey, taskDate } } });
        if (old) await db.agentTaskProgress.delete({ where: { id: old.id } });
        else await db.agentTaskProgress.create({ data: { agentId: agent.id, taskKey, taskDate } });
        return NextResponse.json({ ok: true, completed: !old });
      }
      case "settlement.generate": { const r = needApproved(); if (r) return r; // 生成月结算单
        const period = b.period || new Date().toISOString().slice(0, 7);
        const [y, m] = period.split("-").map(Number);
        const from = new Date(y, m - 1, 1), to = new Date(y, m, 1);
        const orders = await db.order.findMany({ where: { agentSlug: agent.slug, createdAt: { gte: from, lt: to }, status: { in: ["paid", "shipped", "delivered"] } } });
        const comms = await db.commission.findMany({ where: { agentId: agent.id, createdAt: { gte: from, lt: to }, status: { not: "reversed" } } });
        const data = { ordersCount: orders.length, salesAmount: Math.round(orders.reduce((s, o) => s + o.total, 0) * 100) / 100,
          commissionAmount: Math.round(comms.reduce((s, c) => s + c.amount, 0) * 100) / 100, status: "settled" };
        const existedSettlement = await db.settlement.findUnique({ where: { agentId_period: { agentId: agent.id, period } } });
        if (existedSettlement?.status === "paid") return NextResponse.json({ error: "Liquidação já paga, bloqueada / 结算单已付款锁定，不能重算" }, { status: 400 });
        await db.settlement.upsert({ where: { agentId_period: { agentId: agent.id, period } }, update: data, create: { ...data, agentId: agent.id, period } });
        return NextResponse.json({ ok: true, period, ...data });
      }
      case "festival.join": { // 代理同步参加商家节日大促，可自设加码折扣（在其店铺叠加）
        const r = needApproved(); if (r) return r;
        const base = await db.promotion.findFirst({ where: { festivalKey: b.festivalKey, agentId: null, status: "approved" } });
        if (!base) return NextResponse.json({ error: "Campanha não ativa / 商家节日活动未启用" }, { status: 400 });
        const extra = Math.max(0, parseFloat(b.extraDiscount || 0)); // flash:加码率；满减:加码金额
        const discount = base.type === "flash" ? Math.min(0.9, base.discount + extra) : base.discount + extra;
        const existed = await db.promotion.findFirst({ where: { festivalKey: b.festivalKey, agentId: agent.id } });
        const data = { type: base.type, festivalKey: b.festivalKey, titlePt: base.titlePt, titleZh: base.titleZh,
          threshold: base.threshold, discount, bundlePrice: base.bundlePrice, productIdsJson: base.productIdsJson,
          startsAt: base.startsAt, endsAt: base.endsAt };
        const auto = await db.siteSetting.findUnique({ where: { key: "agentPromoAutoApprove" } });
        const status = auto?.value === "1" ? "approved" : "pending";
        const promo = existed ? await db.promotion.update({ where: { id: existed.id }, data: { ...data, status } })
          : await db.promotion.create({ data: { ...data, agentId: agent.id, status } });
        await logOp(user, "agent.festival.join", `${b.festivalKey} extra=${extra}`);
        return NextResponse.json({ ok: true, promotionId: promo.id, status, discount,
          message: status === "approved" ? "已参加并生效" : "已提交，商家审核后在你店铺生效" }); }
      case "face.submit": { // 人脸认证：LGPD同意+活体步骤+自拍；服务商未配置走人工审核，禁止自动通过
        if (!b.biometricConsent) return NextResponse.json({ error: "Consentimento LGPD obrigatório / 必须勾选生物数据同意（LGPD）" }, { status: 400 });
        const img = validateIdentityImage(b.selfieData);
        if (!img.ok) return NextResponse.json({ error: "Envie a selfie / 请上传人脸自拍（JPG/PNG/WebP 1KB-3MB）" }, { status: 400 });
        // 无自勾活体步骤：未接入服务商=人工对照审核；接入后由服务商系统自动判定活体
        const doc = await db.identityDocument.findUnique({ where: { agentId: agent.id } });
        if (!doc) return NextResponse.json({ error: "Envie primeiro o documento / 请先提交证件照片再做人脸比对" }, { status: 400 });
        await db.identityDocument.update({ where: { agentId: agent.id }, data: { selfieData: encryptField(b.selfieData, `identity:${agent.id}:selfieData`), selfieMime: img.mimeType } });
        const result: any = await verifyFaceWithProvider(b.selfieData, decryptField(doc.imageData, `identity:${agent.id}:imageData`), plainSensitive(agent.document, SENSITIVE_CONTEXTS.agentDocument) || null);
        const now = new Date();
        if (result.mode === "provider" && result.passed) {
          await db.agentProfile.update({ where: { id: agent.id }, data: { faceStatus: "passed", faceScore: result.score,
            livenessResult: result.liveness, faceProvider: result.provider, faceCheckedAt: now, faceRejectReason: null, biometricConsentAt: now } });
          await logOp(user, "agent.face.passed", `${result.provider} score=${result.score}`);
          return NextResponse.json({ ok: true, faceStatus: "passed", faceScore: result.score, livenessResult: result.liveness });
        }
        if (result.mode === "provider" && result.score !== null && result.score < 50) {
          await db.agentProfile.update({ where: { id: agent.id }, data: { faceStatus: "failed", faceScore: result.score,
            livenessResult: result.liveness, faceProvider: result.provider, faceCheckedAt: now,
            faceRejectReason: "比对分数过低，请本人重新采集", biometricConsentAt: now } });
          return NextResponse.json({ ok: true, faceStatus: "failed", faceScore: result.score });
        }
        // 未配置服务商/分数中间区：人工审核，明确标注，绝不自动通过
        await db.agentProfile.update({ where: { id: agent.id }, data: { faceStatus: "pending_manual",
          faceScore: result.score ?? null, livenessResult: result.liveness || "manual",
          faceProvider: result.provider || "manual", faceCheckedAt: now, biometricConsentAt: now } });
        await db.notification.create({ data: { audience: "admin", titlePt: `Verificação facial manual ${agent.storeName}`,
          titleZh: `人脸人工审核 ${agent.storeName}`, bodyPt: "Compare selfie x documento no painel de revendedores.",
          bodyZh: "请在代理审核页对照自拍与证件照（未配置服务商或分数需人工确认）。" } }).catch(() => {});
        await logOp(user, "agent.face.pending_manual", result.provider || "manual");
        return NextResponse.json({ ok: true, faceStatus: "pending_manual",
          message: "已提交人工审核（未配置人脸服务商时不自动通过）/ Em análise manual" }); }
      case "plan.subscribe": { // 开通付费版：Mercado Pago 订阅(preapproval)预留，未配密钥=演示开通并标注
        const cfg = await planSettings();
        if (!cfg.enabled) return NextResponse.json({ ok: true, demo: false, message: "付费版未开启：当前全部代理全功能，无需开通。/ Plano pago desativado: todos têm acesso completo." });
        if (hasPaidBenefits(agent, cfg)) return NextResponse.json({ ok: true, already: true, expiresAt: agent.planExpiresAt,
          message: "付费版生效中 / Plano pago ativo" });
        const pay = await paymentConfig();
        const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
        if (!pay.configured) {
          if (process.env.NODE_ENV === "production") // 生产未配置密钥：不免费开通付费版
            return NextResponse.json({ error: "Plano pago indisponível: pagamento não configurado / 付费版暂不可开通（Mercado Pago 未配置），请联系商家" }, { status: 503 });
          // 非生产演示开通30天，明确标注未真实收款
          const exp = new Date(Date.now() + 30 * 864e5);
          await db.agentProfile.update({ where: { id: agent.id }, data: { plan: "paid", planStartedAt: new Date(),
            planExpiresAt: exp, planSubscriptionId: `DEMO-${agent.id.slice(-6)}-${Date.now()}` } });
          await logOp(user, "agent.plan.subscribe.demo", `R$ ${cfg.price}/mês demo`);
          return NextResponse.json({ ok: true, demo: true, expiresAt: exp,
            message: "演示开通成功（Mercado Pago 未配置密钥，未真实收款；配置后走订阅自动扣款）。/ Ativado em modo demonstração, sem cobrança real." });
        }
        // 真实订阅：MP preapproval，付款授权后 webhook 激活
        const res = await fetch("https://api.mercadopago.com/preapproval", { method: "POST",
          headers: { Authorization: `Bearer ${pay.accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ reason: `PEIRUMAN Plano Revendedor Pro R$ ${cfg.price.toFixed(2)}/mês`,
            external_reference: `agent-plan:${agent.id}`, payer_email: user.email,
            back_url: `${site.replace(/\/$/, "")}/agent/plano`,
            auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: cfg.price, currency_id: "BRL" },
            status: "pending" }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.init_point) return NextResponse.json({ error: `Mercado Pago assinatura ${res.status} / 订阅创建失败，请稍后重试` }, { status: 502 });
        await db.agentProfile.update({ where: { id: agent.id }, data: { planSubscriptionId: String(d.id || "") } });
        await logOp(user, "agent.plan.subscribe.mp", String(d.id || ""));
        return NextResponse.json({ ok: true, demo: false, initPoint: d.init_point,
          message: "跳转 Mercado Pago 授权订阅，付款成功后自动开通。/ Autorize a assinatura no Mercado Pago." });
      }
      case "plan.cancel": { // 取消付费版（到期不续；演示立即降回免费版）
        const demo = (agent.planSubscriptionId || "").startsWith("DEMO-");
        await db.agentProfile.update({ where: { id: agent.id }, data: demo
          ? { plan: "free", planExpiresAt: null, planSubscriptionId: null } : { planSubscriptionId: agent.planSubscriptionId } });
        await logOp(user, "agent.plan.cancel", demo ? "demo" : "mp-keep-until-expiry");
        return NextResponse.json({ ok: true, message: demo ? "已取消演示付费版 / Plano demo cancelado"
          : "已记录取消：当前周期到期后不再续费（MP 订阅请同时在 Mercado Pago 取消授权）。/ Cancelamento registrado." });
      }
      case "abandoned.remind": { // 弃购挽回（付费版）：只能挽回自己店铺的弃购
        const r = needApproved(); if (r) return r;
        const g = await paidGate(agent, "Recuperação de carrinho", "弃购挽回");
        if (g) return NextResponse.json({ error: g, code: "PLAN_REQUIRED" }, { status: 403 });
        const cart = await db.abandonedCart.findUnique({ where: { id: b.id } });
        if (!cart || cart.agentSlug !== agent.slug) return NextResponse.json({ error: "Não encontrado / 不是你店铺的弃购记录" }, { status: 404 });
        const out = await remindAbandonedCart(cart.id);
        await logOp(user, "agent.abandoned.remind", cart.id);
        return NextResponse.json(out);
      }
      default: return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) { return NextResponse.json({ error: e.message || "Erro" }, { status: 500 }); }
}
