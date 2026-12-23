"use client";
import { useState } from "react";
import PasswordStrength from "@/components/PasswordStrength";
import { validatePassword } from "@/lib/password";

// 代理账号安全：改登录邮箱/密码（复用 /api/auth/change-password，需校验当前密码，
// 改后其他设备会话失效、本机自动换新 token 不掉线）+ 退出登录 + 退出所有设备
// （POST /api/auth/logout-all includeCurrent，含本机全部失效后跳登录页）。
// 管理员预览模式：改邮箱/改密表单禁用（绝不误改代理账号）；退出按钮可用，
// 退的是管理员本人账号并明确提示，不影响被预览的代理账号。
export default function ContaForm({ email, zh, readOnly }: { email: string; zh: boolean; readOnly: boolean }) {
  const t = (z: string, p: string) => (zh ? z : p);
  const [curEmail, setCurEmail] = useState(email);
  const [newEmail, setNewEmail] = useState("");
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const [loMsg, setLoMsg] = useState(""); const [loOk, setLoOk] = useState(false); const [loBusy, setLoBusy] = useState(false);
  const [outBusy, setOutBusy] = useState(false); const [outMsg, setOutMsg] = useState("");

  const submit = async (e: any) => {
    e.preventDefault(); if (readOnly) return;
    setMsg(""); setOk(false);
    const emailChanged = !!newEmail.trim() && newEmail.trim().toLowerCase() !== curEmail.toLowerCase();
    const pwChanged = !!next;
    if (!emailChanged && !pwChanged) { setMsg(t("没有要修改的内容：填新邮箱或新密码再保存。", "Nada para alterar: informe um novo e-mail ou uma nova senha.")); return; }
    if (pwChanged) {
      const pw = validatePassword(next);
      if (!pw.ok) { setMsg(t("新密码太简单：至少8位，且必须同时包含字母和数字。", "Senha fraca: mínimo 8 caracteres, com letras e números.")); return; }
      if (next !== confirm) { setMsg(t("两次输入的新密码不一致。", "As senhas não conferem.")); return; }
      if (next === cur) { setMsg(t("新密码不能和当前密码相同。", "A nova senha deve ser diferente da atual.")); return; }
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: cur, newPassword: pwChanged ? next : undefined,
          newEmail: emailChanged ? newEmail.trim() : undefined }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) {
        setOk(true); setMsg(d.message || t("已修改。", "Alteração salva."));
        if (d.email) { setCurEmail(d.email); setNewEmail(""); }
        setCur(""); setNext(""); setConfirm("");
      } else setMsg(d.error || t("修改失败，请重试。", "Falha ao alterar. Tente novamente."));
    } catch { setMsg(t("网络错误，请重试。", "Erro de rede. Tente novamente.")); }
    setBusy(false);
  };

  // 普通退出登录：清本机 cookie 后跳登录页。预览模式也可用（退管理员本人账号）。
  const logout = async () => {
    if (outBusy) return;
    if (!window.confirm(readOnly
      ? t("当前是管理员预览，退出登录将退出管理员账号（不影响代理账号）。确定退出？",
          "Prévia do administrador: sair encerra a conta do administrador (não afeta o revendedor). Confirmar?")
      : t("确定退出登录？", "Deseja sair da conta?"))) return;
    setOutBusy(true); setOutMsg("");
    try {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      if (!r.ok) throw new Error("logout failed");
      location.href = "/conta?tab=login";
    } catch { setOutMsg(t("退出失败，请检查网络后重试。", "Falha ao sair. Verifique a conexão e tente novamente.")); setOutBusy(false); }
  };

  // 退出所有设备（含本机）：全部会话失效后跳登录页，点了必有明确结果。
  const logoutAll = async () => {
    if (loBusy) return;
    if (!window.confirm(readOnly
      ? t("当前是管理员预览，退出所有设备将退出管理员账号在所有手机/电脑上的登录（含本机），不影响代理账号。确定？",
          "Prévia do administrador: encerra a conta do administrador em todos os dispositivos, incluindo este. Não afeta o revendedor. Confirmar?")
      : t("退出所有设备？所有手机/电脑上的登录（含本机）会立即失效，需要重新登录。",
          "Encerrar as sessões em todos os dispositivos, incluindo este? Será preciso entrar novamente."))) return;
    setLoBusy(true); setLoMsg(""); setLoOk(false);
    try {
      const r = await fetch("/api/auth/logout-all", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeCurrent: true }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok !== false) { location.href = "/conta?tab=login"; return; }
      setLoMsg(d.error || t("操作失败，请稍后再试。", "Falha na operação. Tente novamente."));
    } catch { setLoMsg(t("网络错误，请重试。", "Erro de rede. Tente novamente.")); }
    setLoBusy(false);
  };

  const input = "w-full border rounded-xl px-4 py-3 bg-white disabled:bg-gray-100 disabled:text-gray-400";
  return (
    <div className="space-y-5">
      <section className="border-2 border-black rounded-3xl p-5 bg-white">
        <div className="font-black text-lg">🔐 {t("修改登录邮箱 / 密码", "Alterar e-mail / senha")}</div>
        <p className="text-sm text-gray-600 mt-1">
          {t("当前登录邮箱：", "E-mail de login atual: ")}<b className="text-black">{curEmail}</b>。
          {t("修改前要输入当前密码；改后其他设备会自动退出登录，本机不用重新登录。改邮箱后需重新验证新邮箱。",
            "Informe a senha atual para confirmar. Após a alteração, os outros dispositivos são desconectados e este continua conectado. Ao trocar o e-mail, será preciso confirmá-lo novamente.")}
        </p>
        <form onSubmit={submit} className="mt-4 grid sm:grid-cols-2 gap-3">
          <label className="text-sm font-bold">{t("新登录邮箱（不改留空）", "Novo e-mail (deixe vazio para manter)")}
            <input type="email" autoComplete="email" disabled={readOnly} className={`${input} mt-1 font-normal`}
              placeholder={curEmail} value={newEmail} onChange={e => setNewEmail(e.target.value)} /></label>
          <label className="text-sm font-bold">{t("当前密码（必填）", "Senha atual (obrigatória)")}
            <input type="password" required autoComplete="current-password" disabled={readOnly} className={`${input} mt-1 font-normal`}
              placeholder={t("输入当前密码确认身份", "Confirme sua identidade")} value={cur} onChange={e => setCur(e.target.value)} /></label>
          <label className="text-sm font-bold">{t("新密码（不改留空，至少8位含字母+数字）", "Nova senha (vazio = manter; mín. 8, letras e números)")}
            <input type="password" autoComplete="new-password" disabled={readOnly} className={`${input} mt-1 font-normal`}
              placeholder={t("新密码", "Nova senha")} value={next} onChange={e => setNext(e.target.value)} /></label>
          <label className="text-sm font-bold">{t("再输入一次新密码", "Repita a nova senha")}
            <input type="password" autoComplete="new-password" disabled={readOnly} className={`${input} mt-1 font-normal`}
              placeholder={t("重复新密码", "Repita a senha")} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
          {next && <div className="sm:col-span-2"><PasswordStrength value={next} zh={zh} /></div>}
          {msg && <p className={`sm:col-span-2 text-sm font-bold ${ok ? "text-green-700" : "text-red-600"}`}>{msg}</p>}
          <button disabled={busy || readOnly} className="sm:col-span-2 bg-black text-white font-black py-3.5 rounded-full disabled:opacity-40">
            {busy ? t("保存中...", "Salvando...") : t("保存账号 / 密码修改", "Salvar alteração")}</button>
        </form>
      </section>

      <section className="border rounded-3xl p-5 bg-white">
        <div className="font-black text-lg">{t("登录设备", "Dispositivos conectados")}</div>
        <p className="text-sm text-gray-600 mt-1">
          {t("怀疑账号在别的手机/电脑上被登录？一键退出所有设备（含本机），之后重新登录。",
            "Suspeita de acesso em outro aparelho? Encerre as sessões em todos os dispositivos, incluindo este, e entre novamente.")}
          {readOnly && t("（管理员预览：退的是管理员账号，不影响代理账号。）",
            " (Prévia do administrador: encerra a conta do administrador, sem afetar o revendedor.)")}
        </p>
        {loMsg && <p className={`text-sm font-bold mt-3 ${loOk ? "text-green-700" : "text-red-600"}`}>{loMsg}</p>}
        <button type="button" onClick={logoutAll} disabled={loBusy}
          className="mt-4 w-full sm:w-auto min-h-[52px] border-2 border-red-500 text-red-600 font-black px-6 py-3 rounded-full disabled:opacity-40 hover:bg-red-500 hover:text-white transition">
          {loBusy ? t("处理中...", "Processando...") : t("退出所有设备", "Encerrar sessões em todos os dispositivos")}</button>
      </section>

      <section className="border rounded-3xl p-5 bg-white">
        <div className="font-black text-lg">{t("退出登录", "Sair da conta")}</div>
        <p className="text-sm text-gray-600 mt-1">
          {readOnly
            ? t("退出当前管理员账号，返回登录页（不影响代理账号）。", "Encerra a conta do administrador e volta ao login (não afeta o revendedor).")
            : t("只退出这台设备，其他设备保持登录。", "Encerra apenas neste aparelho; os outros continuam conectados.")}
        </p>
        {outMsg && <p className="text-sm font-bold mt-3 text-red-600">{outMsg}</p>}
        <button type="button" onClick={logout} disabled={outBusy}
          className="mt-4 w-full min-h-[52px] bg-red-600 text-white font-black px-6 py-3.5 rounded-full disabled:opacity-40 hover:bg-red-700 transition">
          {outBusy ? t("退出中...", "Saindo...") : t("退出登录", "Sair da conta")}</button>
      </section>
    </div>
  );
}
