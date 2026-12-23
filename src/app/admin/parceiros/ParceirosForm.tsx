"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, ImageInput, refreshKeepScroll } from "@/components/AdminUI";
import { toast } from "@/components/Toast";
import {
  PARCEIROS_MODULE_LABELS, parceirosVideoEmbed,
  type ParceirosConfig, type ParceirosItem,
} from "@/lib/parceiros";

// 后台「代理落地页」编辑表单：整份配置 JSON 存 SiteSetting parceirosConfig（settings.save）。
const input = "w-full border rounded-xl px-3 py-2 text-sm";
const label = "block text-xs font-bold text-gray-500 mb-1";

function Field({ title, value, onChange, textarea }: {
  title: string; value: string; onChange: (v: string) => void; textarea?: boolean;
}) {
  return (
    <div>
      <span className={label}>{title}</span>
      {textarea
        ? <textarea className={input} rows={3} value={value} onChange={e => onChange(e.target.value)} />
        : <input className={input} value={value} onChange={e => onChange(e.target.value)} />}
    </div>
  );
}

function ItemList({ title, hint, items, onChange, max }: {
  title: string; hint?: string; items: ParceirosItem[];
  onChange: (items: ParceirosItem[]) => void; max: number;
}) {
  const set = (i: number, k: keyof ParceirosItem, v: string) =>
    onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-3">
      <div className="font-bold">{title}</div>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
      {items.map((it, i) => (
        <div key={i} className="border rounded-xl p-3 space-y-2 bg-gray-50">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400">#{i + 1}</span>
            <button type="button" className="text-xs text-red-600"
              onClick={() => onChange(items.filter((_, j) => j !== i))}>删除</button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <Field title="标题（葡语）" value={it.titlePt} onChange={v => set(i, "titlePt", v)} />
            <Field title="标题（中文）" value={it.titleZh} onChange={v => set(i, "titleZh", v)} />
            <Field title="说明（葡语）" value={it.descPt} onChange={v => set(i, "descPt", v)} textarea />
            <Field title="说明（中文）" value={it.descZh} onChange={v => set(i, "descZh", v)} textarea />
          </div>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="text-sm border rounded-full px-4 py-1.5"
          onClick={() => onChange([...items, { titlePt: "", titleZh: "", descPt: "", descZh: "" }])}>
          + 新增一条
        </button>
      )}
    </section>
  );
}

export default function ParceirosForm({ initial }: { initial: ParceirosConfig }) {
  const router = useRouter();
  const [cfg, setCfg] = useState<ParceirosConfig>(initial);
  const [videosText, setVideosText] = useState(initial.videos.join("\n"));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof ParceirosConfig>(k: K, v: ParceirosConfig[K]) =>
    setCfg(prev => ({ ...prev, [k]: v }));

  const videoLines = videosText.split("\n").map(s => s.trim()).filter(Boolean);
  const invalidVideos = videoLines.filter(v => !parceirosVideoEmbed(v));

  const moveModule = (i: number, dir: -1 | 1) => {
    const modules = [...cfg.modules];
    const j = i + dir;
    if (j < 0 || j >= modules.length) return;
    [modules[i], modules[j]] = [modules[j], modules[i]];
    set("modules", modules);
  };

  const save = async () => {
    setSaving(true);
    const data: ParceirosConfig = { ...cfg, videos: videoLines.filter(v => parceirosVideoEmbed(v)) };
    const d = await callApi("/api/admin", {
      action: "settings.save", data: { parceirosConfig: JSON.stringify(data) },
    });
    setSaving(false);
    if (d.ok) { toast("已保存，前台 /parceiros 立即生效", true); refreshKeepScroll(router); }
  };

  const saveBtn = (
    <button type="button" disabled={saving} onClick={save}
      className="bg-black text-white font-bold px-6 py-2.5 rounded-full text-sm disabled:opacity-50">
      {saving ? "保存中..." : "保存配置"}
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-black">代理落地页 /parceiros</h1>
        <a href="/parceiros" target="_blank" className="text-sm border rounded-full px-4 py-1.5">前台预览 ↗</a>
        <span className="ml-auto">{saveBtn}</span>
      </div>
      <p className="text-sm text-gray-500">
        招募落地页内容配置：葡语为前台默认语言，中文在访客切换中文时显示。保存后立即生效。
        实力展示与评价只填已确认的事实——<strong className="text-red-600">未确认的数字（工厂/仓库面积、代理数量、收入等）不要填写</strong>，
        评价请替换为真实代理评价后再开启该模块。
      </p>

      <section className="border rounded-2xl p-4 bg-white space-y-2">
        <div className="font-bold">模块显隐与排序</div>
        <p className="text-xs text-gray-400">勾选=前台显示；上下箭头调整顺序。代理评价默认隐藏，填好真实评价后再勾选开启。</p>
        {cfg.modules.map((m, i) => (
          <div key={m.id} className="flex items-center gap-3 border rounded-xl px-3 py-2">
            <label className="flex items-center gap-2 text-sm flex-1">
              <input type="checkbox" checked={m.visible}
                onChange={e => set("modules", cfg.modules.map((x, j) => j === i ? { ...x, visible: e.target.checked } : x))} />
              {PARCEIROS_MODULE_LABELS[m.id]}
            </label>
            <button type="button" className="text-sm border rounded-full px-2.5 py-0.5 disabled:opacity-30"
              disabled={i === 0} onClick={() => moveModule(i, -1)}>↑</button>
            <button type="button" className="text-sm border rounded-full px-2.5 py-0.5 disabled:opacity-30"
              disabled={i === cfg.modules.length - 1} onClick={() => moveModule(i, 1)}>↓</button>
          </div>
        ))}
      </section>

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">主海报</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field title="小字 Eyebrow（葡语）" value={cfg.heroEyebrowPt} onChange={v => set("heroEyebrowPt", v)} />
          <Field title="小字 Eyebrow（中文）" value={cfg.heroEyebrowZh} onChange={v => set("heroEyebrowZh", v)} />
          <Field title="大标题（葡语）" value={cfg.heroTitlePt} onChange={v => set("heroTitlePt", v)} />
          <Field title="大标题（中文）" value={cfg.heroTitleZh} onChange={v => set("heroTitleZh", v)} />
          <Field title="副标题（葡语）" value={cfg.heroSubPt} onChange={v => set("heroSubPt", v)} textarea />
          <Field title="副标题（中文）" value={cfg.heroSubZh} onChange={v => set("heroSubZh", v)} textarea />
          <Field title="注册按钮（葡语）" value={cfg.heroBtnPt} onChange={v => set("heroBtnPt", v)} />
          <Field title="注册按钮（中文）" value={cfg.heroBtnZh} onChange={v => set("heroBtnZh", v)} />
        </div>
        <ImageInput label="海报背景图（留空用黑白渐变）" hint="推荐尺寸 1920×1080（16:9 横图），图上会压暗以保证白字可读"
          value={cfg.heroImageUrl} onChange={(v: string) => set("heroImageUrl", v)} />
      </section>

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">模式介绍（四步开店为固定流程，无需配置）</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field title="标题（葡语）" value={cfg.modeTitlePt} onChange={v => set("modeTitlePt", v)} />
          <Field title="标题（中文）" value={cfg.modeTitleZh} onChange={v => set("modeTitleZh", v)} />
          <Field title="说明（葡语）" value={cfg.modeTextPt} onChange={v => set("modeTextPt", v)} textarea />
          <Field title="说明（中文）" value={cfg.modeTextZh} onChange={v => set("modeTextZh", v)} textarea />
        </div>
      </section>

      <ItemList title="优势（默认四条：无需囤货/总部代发/独立商城/一件铺货）"
        items={cfg.advantages} onChange={v => set("advantages", v)} max={8} />

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">实力展示</div>
        <p className="text-xs text-red-600">
          只写已确认事实（巴西本地发货 / 总部代发 / 圣保罗发货）。未确认的工厂、仓库面积、代理数量、销量等数字不要填写。
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field title="标题（葡语）" value={cfg.strengthTitlePt} onChange={v => set("strengthTitlePt", v)} />
          <Field title="标题（中文）" value={cfg.strengthTitleZh} onChange={v => set("strengthTitleZh", v)} />
          <Field title="说明（葡语）" value={cfg.strengthTextPt} onChange={v => set("strengthTextPt", v)} textarea />
          <Field title="说明（中文）" value={cfg.strengthTextZh} onChange={v => set("strengthTextZh", v)} textarea />
        </div>
        <ImageInput label="实力展示图（仓库/发货实拍，留空用渐变）" hint="推荐尺寸 1600×1200（4:3）"
          value={cfg.strengthImageUrl} onChange={(v: string) => set("strengthImageUrl", v)} />
      </section>
      <ItemList title="实力要点（默认三条）" items={cfg.strengthPoints}
        onChange={v => set("strengthPoints", v)} max={6} />

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">教学视频</div>
        <p className="text-xs text-gray-400">
          每行一个链接，最多 6 条。只支持 YouTube 链接（youtube.com / youtu.be，自动转嵌入播放）
          或 mp4/webm 直链（https 或站内 /videos/... 路径）；其它域名会被拒绝。留空时前台隐藏教学视频模块。
        </p>
        <textarea className={input} rows={4} value={videosText} onChange={e => setVideosText(e.target.value)}
          placeholder={"https://www.youtube.com/watch?v=xxxx\nhttps://exemplo.com/tutorial.mp4"} />
        {invalidVideos.length > 0 && (
          <p className="text-xs text-red-600">
            以下链接不被接受，保存时会被丢弃：{invalidVideos.join("；")}
          </p>
        )}
      </section>

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">代理评价（默认隐藏）</div>
        <p className="text-xs text-red-600">
          默认是标注「示例」的占位文案。替换为真实代理评价后，再到上方「模块显隐与排序」勾选开启「代理评价」。
        </p>
        {cfg.testimonials.map((item, i) => (
          <div key={i} className="border rounded-xl p-3 space-y-2 bg-gray-50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-400">#{i + 1}</span>
              <button type="button" className="text-xs text-red-600"
                onClick={() => set("testimonials", cfg.testimonials.filter((_, j) => j !== i))}>删除</button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <Field title="姓名/身份（葡语）" value={item.namePt}
                onChange={v => set("testimonials", cfg.testimonials.map((x, j) => j === i ? { ...x, namePt: v } : x))} />
              <Field title="姓名/身份（中文）" value={item.nameZh}
                onChange={v => set("testimonials", cfg.testimonials.map((x, j) => j === i ? { ...x, nameZh: v } : x))} />
              <Field title="评价内容（葡语）" value={item.textPt} textarea
                onChange={v => set("testimonials", cfg.testimonials.map((x, j) => j === i ? { ...x, textPt: v } : x))} />
              <Field title="评价内容（中文）" value={item.textZh} textarea
                onChange={v => set("testimonials", cfg.testimonials.map((x, j) => j === i ? { ...x, textZh: v } : x))} />
            </div>
          </div>
        ))}
        {cfg.testimonials.length < 12 && (
          <button type="button" className="text-sm border rounded-full px-4 py-1.5"
            onClick={() => set("testimonials", [...cfg.testimonials, { namePt: "", nameZh: "", textPt: "", textZh: "" }])}>
            + 新增一条评价
          </button>
        )}
      </section>

      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">FAQ（默认 5 问）</div>
        <p className="text-xs text-gray-400">
          WhatsApp 咨询按钮自动使用「系统设置」里的客服 WhatsApp 号，无需在此填写（未填号码时按钮不显示）。
        </p>
        {cfg.faq.map((f, i) => (
          <div key={i} className="border rounded-xl p-3 space-y-2 bg-gray-50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-400">#{i + 1}</span>
              <button type="button" className="text-xs text-red-600"
                onClick={() => set("faq", cfg.faq.filter((_, j) => j !== i))}>删除</button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <Field title="问题（葡语）" value={f.qPt}
                onChange={v => set("faq", cfg.faq.map((x, j) => j === i ? { ...x, qPt: v } : x))} />
              <Field title="问题（中文）" value={f.qZh}
                onChange={v => set("faq", cfg.faq.map((x, j) => j === i ? { ...x, qZh: v } : x))} />
              <Field title="回答（葡语）" value={f.aPt} textarea
                onChange={v => set("faq", cfg.faq.map((x, j) => j === i ? { ...x, aPt: v } : x))} />
              <Field title="回答（中文）" value={f.aZh} textarea
                onChange={v => set("faq", cfg.faq.map((x, j) => j === i ? { ...x, aZh: v } : x))} />
            </div>
          </div>
        ))}
        {cfg.faq.length < 15 && (
          <button type="button" className="text-sm border rounded-full px-4 py-1.5"
            onClick={() => set("faq", [...cfg.faq, { qPt: "", qZh: "", aPt: "", aZh: "" }])}>
            + 新增一问
          </button>
        )}
      </section>

      <div className="flex justify-end">{saveBtn}</div>
    </div>
  );
}
