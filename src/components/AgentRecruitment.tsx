import Link from "next/link";

// 代理招募区块：已从首页移到代理中心（/revenda 公开页与 /agent 看板顶部）
export default function AgentRecruitment({ zh, ctaHref, ctaLabel, note }: {
  zh: boolean; ctaHref?: string; ctaLabel?: string; note?: string;
}) {
  const audiences = zh
    ? [["给在家照顾孩子的宝妈", "利用碎片时间，在家也能开店"], ["给做内容的人", "把粉丝和内容变成收入"], ["给想赚外快的人", "下班后多一份副业收入"]]
    : [["Para mães que cuidam da casa", "Venda nos intervalos do dia, sem sair de casa"], ["Para quem cria conteúdo", "Transforme audiência em renda"], ["Para quem quer uma renda extra", "Uma atividade flexível além do trabalho"]];
  const steps = zh
    ? [["一键铺货", "选好产品，一键上架到你的店铺"], ["我们发货", "库存、打包和配送都由 PEIRUMAN 负责"], ["Pix 提现", "出单赚佣金，按规则提现到 Pix"]]
    : [["Publique em 1 clique", "Escolha os produtos e monte sua loja"], ["Nós enviamos", "Estoque, embalagem e entrega são com a PEIRUMAN"], ["Receba via Pix", "Ganhe comissão nas vendas e saque via Pix"]];
  return (
    <div className="bg-black text-white px-6 py-12 sm:px-12 sm:py-16">
      <div className="max-w-3xl">
        <div className="text-[11px] font-bold uppercase tracking-[0.28em] text-white/60">{zh ? "PEIRUMAN 代理合作" : "Revenda PEIRUMAN"}</div>
        <h2 className="mt-4 text-3xl sm:text-5xl font-extrabold uppercase leading-[1.02] tracking-tight">
          {zh ? "你只管卖，我们负责发货。" : "Você vende, a gente entrega."}
        </h2>
        <p className="mt-5 text-white/70 text-base sm:text-lg leading-relaxed">
          {zh ? "拥有自己的店铺，无需囤货、不出家门，利润直接到你的 Pix。" : "Sua loja própria, sem estoque e sem sair de casa — lucro direto no seu Pix."}
        </p>
      </div>
      <div className="mt-10 grid sm:grid-cols-3 border-y border-white/20 divide-y sm:divide-y-0 sm:divide-x divide-white/20">
        {audiences.map(([name, desc]) => (
          <div key={name} className="py-6 sm:px-6 first:sm:pl-0 last:sm:pr-0">
            <div className="font-bold uppercase tracking-wide">{name}</div>
            <p className="mt-2 text-sm leading-relaxed text-white/60">{desc}</p>
          </div>))}
      </div>
      <ol className="mt-10 grid sm:grid-cols-3 gap-8">
        {steps.map(([name, desc], i) => (
          <li key={name}>
            <div className="text-sm font-bold text-white/40">0{i + 1}</div>
            <div className="mt-2 font-bold uppercase tracking-wide">{name}</div>
            <p className="mt-2 text-sm leading-relaxed text-white/60">{desc}</p>
          </li>))}
      </ol>
      <div className="mt-12 flex flex-wrap items-center gap-5">
        <Link href={ctaHref || "/conta?tab=register&role=agent"} className="bg-white text-black text-xs font-bold uppercase tracking-[0.2em] px-9 py-4 rounded-full hover:bg-neutral-200 transition">
          {ctaLabel || (zh ? "免费成为代理" : "Quero revender")}
        </Link>
        <span className="text-xs text-white/50">
          {note || (zh ? "注册后需完成实名审核，佣金按平台规则结算。" : "Cadastro sujeito à verificação de identidade e às regras de comissão.")}
        </span>
      </div>
    </div>
  );
}
