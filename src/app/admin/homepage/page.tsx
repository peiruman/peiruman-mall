import { db, getSettings } from "@/lib/db";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import SectionOrder from "./SectionOrder";
import ProductSectionOrder from "./ProductSectionOrder";
import PosterSectionOrder from "./PosterSectionOrder";
import HomeModuleOrder from "./HomeModuleOrder";
import ActivityConfig from "./ActivityConfig";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminHomepage() {
  await requirePermission("homepage"); // 服务端权限守卫：无 homepage 权限不查数据、跳回看板
  const [sections, categories, settings, actProducts] = await Promise.all([db.homepageSection.findMany({ orderBy: { sort: "asc" } }), db.category.findMany({ orderBy: { sort: "asc" } }), getSettings().catch(() => ({} as Record<string, string>)),
    db.product.findMany({ where: { active: true }, orderBy: { salesCount: "desc" }, take: 300, select: { id: true, nameZh: true, namePt: true, imageUrl: true } })]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">首页装修</h1>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-3">模板库（一键套用，将重建栏目组合）</div>
        <div className="flex gap-2 flex-wrap">
          <ActionBtn body={{ action: "section.template", template: "poster" }} label="大气海报版" confirmText="套用将重建首页栏目，确认？" className="text-sm bg-brand text-white rounded-full px-4 py-2" />
          <ActionBtn body={{ action: "section.template", template: "clean" }} label="简约清新版" confirmText="套用将重建首页栏目，确认？" className="text-sm border rounded-full px-4 py-2" />
          <ActionBtn body={{ action: "section.template", template: "promo" }} label="促销爆款版" confirmText="套用将重建首页栏目，确认？" className="text-sm border rounded-full px-4 py-2" />
          <a href="/" target="_blank" className="text-sm border rounded-full px-4 py-2">桌面预览 ↗</a>
          <a href="/" target="_blank" className="text-sm border rounded-full px-4 py-2">手机预览（缩小窗口）↗</a>
        </div>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-2">📣 广告位（海报位）说明与入口</div>
        <p className="text-sm text-gray-600 leading-relaxed">
          本站没有独立的「广告位」表，首页广告位就是下方栏目里的海报位，改图/改链接/排序/隐藏都在本页完成，保存即生效：
          <b>主海报</b>（栏目类型 hero，当前 {sections.filter(s => s.type === "hero").length} 个、显示中 {sections.filter(s => s.type === "hero" && s.visible).length} 个）是首页顶部大图；
          <b>活动横幅</b>（栏目类型 banner，当前 {sections.filter(s => s.type === "banner").length} 个、显示中 {sections.filter(s => s.type === "banner" && s.visible).length} 个）用作活动专题封面与跳转链接；
          <b>本周特惠海报</b>在本页下方「专题文案/图：本周特惠」表单换图，显隐在「本周特惠显示」调（服饰/科技/户外专题已移除，与上方按品类逛重复）；
          <b>品牌故事图</b>在本页下方品牌模块表单。新增广告位：在下方「新增栏目」选 hero 或 banner、传图（推荐 1920×1080）填链接；
          已有广告位：在下方栏目列表里编辑图片/链接、上下移排序、隐藏/显示。整页模块（含海报段）顺序与隐藏在「首页模块顺序与显示」。
          代理招募页广告位在 <a href="/admin/parceiros" className="text-brand font-bold">🤝 代理落地页</a>，
          真人实拍墙在 <a href="/admin/real-life" className="text-brand font-bold">📸 真人实拍墙</a>，
          导航类目（顶部菜单）排序/隐藏在 <a href="/admin/categorias" className="text-brand font-bold">🗂️ 类目管理</a>。
        </p>
      </section>
      <HomeModuleOrder initial={settings.homeModuleConfig} legacyOrder={settings.homePosterOrder} legacyHidden={settings.homePosterHidden} />
      <PosterSectionOrder initialOrder={settings.homePosterOrder} initialHidden={settings.homePosterHidden} />
      <ActivityConfig initial={settings.activityConfig} products={JSON.parse(JSON.stringify(actProducts))} />
      <ProductSectionOrder initial={settings.homeSectionOrder} />
      <SectionOrder sections={JSON.parse(JSON.stringify(sections))} />
      <SimpleForm title="新增栏目" action="section.save" fields={[
        { key: "type", label: "栏目类型（category=类目产品）", type: "select", options: ["hero", "categories", "category", "featured", "new", "banner", "video"] },
        { key: "categorySlug", label: "调用类目（类目产品栏目必填）", type: "select", options: ["", ...categories.map(c => c.slug)] },
        { key: "titleZh", label: "标题（中文）" }, { key: "titlePt", label: "标题（葡语）" },
        { key: "imageUrl", label: "图片（海报/横幅/视频封面）", type: "image", hint: "推荐尺寸 1920×1080（16:9 横图）" }, { key: "videoUrl", label: "视频URL MP4/WebM（视频卡片栏目）" }, { key: "linkUrl", label: "链接（如 /produtos）" },
        { key: "layout", label: "布局", type: "select", options: ["grid4", "grid2", "list"] }]} />
      {([
        ["topicActivity", "专题文案/图：本周特惠", "推荐尺寸 1600×900（16:9）；留空用活动横幅图/特惠商品图与默认文案"],
      ] as const).map(([prefix, title, hint]) => (
        <SimpleForm key={prefix} title={title} action="settings.save"
          initial={Object.fromEntries(["EyebrowPt", "EyebrowZh", "TitlePt", "TitleZh", "SubPt", "SubZh", "BtnPt", "BtnZh", "ImageUrl"].map(k => [prefix + k, settings[prefix + k] || ""]))}
          fields={[
            { key: prefix + "EyebrowPt", label: "小字 Eyebrow（葡语，留空默认）" }, { key: prefix + "EyebrowZh", label: "小字 Eyebrow（中文，留空默认）" },
            { key: prefix + "TitlePt", label: "大标题（葡语，留空默认）" }, { key: prefix + "TitleZh", label: "大标题（中文，留空默认）" },
            { key: prefix + "SubPt", label: "副标题（葡语，留空默认）" }, { key: prefix + "SubZh", label: "副标题（中文，留空默认）" },
            { key: prefix + "BtnPt", label: "按钮（葡语，留空默认）" }, { key: prefix + "BtnZh", label: "按钮（中文，留空默认）" },
            { key: prefix + "ImageUrl", label: "专题封面图（优先于类目封面/商品图）", type: "image", hint },
          ]} />))}
      <SimpleForm title="品牌卡（与代理卡并排；首页模块顺序里可排序/隐藏）" action="settings.save"
        initial={Object.fromEntries(["brandEyebrowPt", "brandEyebrowZh", "brandTitlePt", "brandTitleZh", "brandSubPt", "brandSubZh", "brandBtnPt", "brandBtnZh", "brandImageUrl", "brandLinkUrl"].map(k => [k, settings[k] || ""]))}
        fields={[
          { key: "brandEyebrowPt", label: "小字 Eyebrow（葡语，留空默认 PEIRUMAN）" }, { key: "brandEyebrowZh", label: "小字 Eyebrow（中文，留空默认）" },
          { key: "brandTitlePt", label: "大标题（葡语，留空默认：巴西本地发货）" }, { key: "brandTitleZh", label: "大标题（中文，留空默认）" },
          { key: "brandSubPt", label: "副标题（葡语，留空默认）" }, { key: "brandSubZh", label: "副标题（中文，留空默认）" },
          { key: "brandBtnPt", label: "按钮（葡语，留空默认）" }, { key: "brandBtnZh", label: "按钮（中文，留空默认）" },
          { key: "brandImageUrl", label: "品牌图（真实仓库/场景图，留空用渐变底）", type: "image", hint: "推荐尺寸 1200×800（横图，左侧留文字空间）" },
          { key: "brandLinkUrl", label: "按钮链接（留空默认 /sobre）" },
        ]} />

      <SimpleForm title="代理卡（与品牌卡并排；首页模块顺序里可排序/隐藏）" action="settings.save"
        initial={Object.fromEntries(["agentEyebrowPt", "agentEyebrowZh", "agentTitlePt", "agentTitleZh", "agentSubPt", "agentSubZh", "agentBtnPt", "agentBtnZh", "agentImageUrl", "agentLinkUrl"].map(k => [k, settings[k] || ""]))}
        fields={[
          { key: "agentEyebrowPt", label: "小字 Eyebrow（葡语，留空默认）" }, { key: "agentEyebrowZh", label: "小字 Eyebrow（中文，留空默认）" },
          { key: "agentTitlePt", label: "大标题（葡语，留空默认：Você vende, a gente entrega.）" }, { key: "agentTitleZh", label: "大标题（中文，留空默认：你来卖，我们发货。）" },
          { key: "agentSubPt", label: "副标题（葡语，留空默认）" }, { key: "agentSubZh", label: "副标题（中文，留空默认）" },
          { key: "agentBtnPt", label: "按钮（葡语，留空默认 Seja um parceiro）" }, { key: "agentBtnZh", label: "按钮（中文，留空默认）" },
          { key: "agentImageUrl", label: "代理图（创业场景图，留空用渐变底）", type: "image", hint: "推荐尺寸 1200×800（横图，左侧留文字空间）" },
          { key: "agentLinkUrl", label: "按钮链接（留空默认 /parceiros）" },
        ]} />
      <p className="text-xs text-gray-400">栏目保存后立即反映到前台首页；首页模块默认主海报→品类入口→购物保障→商品选项卡→本周特惠→品牌/代理双卡→视频，可在上方「首页模块顺序与显示」排序/隐藏；代理招募详情与报名在代理中心 /revenda。首页固定展示新品（创建时间降序）、热卖（销量降序）、内裤（lingerie）、袜子（calcados-meias）四个产品分区，顺序在上方「首页产品分区顺序」里上下移动即可，无需在此添加；featured/new 及袜子/内裤类目栏目不会重复展示。新增其他类目（如户外）后：选「category 类目产品栏目」+ 调用类目 outdoor，首页即展示该类目产品。现有类目：{categories.map(c => `${c.icon || ""}${c.nameZh}(${c.slug})`).join("、")}</p>
    </div>
  );
}
