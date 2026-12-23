"use client";
import { useEffect, useState } from "react";

// 双重验证（TOTP）绑定组件：可选启用、默认关闭。流程：输密码生成密钥 ->
// 在验证器App（Google Authenticator / Microsoft Authenticator / Authy）手动添加密钥 ->
// 保存8个恢复码 -> 输入当前6位码确认启用。密钥与恢复码明文只显示这一次。
// 不用第三方二维码接口生成二维码（会把密钥发给第三方），手动输入密钥同样安全。
type Status = { enabled: boolean; pending: boolean; recoveryLeft: number; createdAt: string | null };
type Setup = { secret: string; otpauthUri: string; recoveryCodes: string[] };

const input = "w-full border rounded-xl px-4 py-3";
const grouped = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();

export default function TotpSetup() {
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const load = () => fetch("/api/auth/totp").then(r => r.json())
    .then(d => d.ok && setStatus(d)).catch(() => {});
  useEffect(() => { load(); }, []);

  const post = async (body: any) => {
    setBusy(true); setMsg(""); setOk(false);
    const r = await fetch("/api/auth/totp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    return d;
  };
  const fail = (d: any) => setMsg(d.error || "操作失败，请重试。");
  const copy = (text: string, tag: string) => { navigator.clipboard?.writeText(text); setCopied(tag); };

  const startSetup = async () => {
    const d = await post({ action: "setup", password });
    if (d.ok) { setSetup(d); setPassword(""); setCode(""); }
    else fail(d);
  };
  const confirmSetup = async () => {
    const d = await post({ action: "confirm", code });
    if (d.ok) {
      setSetup(null); setCode(""); setOk(true);
      setMsg("✅ 双重验证已启用！以后登录输完密码，还要输入验证器App的6位验证码。恢复码请务必保存好。");
      load();
    } else fail(d);
  };
  const cancel = async () => {
    await post({ action: "cancel" });
    setSetup(null); setCode(""); setMsg("已取消本次绑定，登录方式不变（仅密码）。"); load();
  };
  const disable = async () => {
    if (!window.confirm("确定停用双重验证？停用后登录只需密码，账号安全性降低。")) return;
    const d = await post({ action: "disable", password: disablePassword, code: disableCode });
    if (d.ok) {
      setShowDisable(false); setDisablePassword(""); setDisableCode(""); setOk(true);
      setMsg("双重验证已停用，登录恢复为仅密码。"); load();
    } else fail(d);
  };

  return (
    <section className="border rounded-2xl p-4 bg-white">
      <div className="font-black">🛡️ 双重验证（TOTP 动态验证码）</div>
      <p className="text-sm text-gray-500 mt-1">
        可选启用、默认关闭。启用后登录除密码外，还要输入手机验证器App（Google Authenticator /
        Microsoft Authenticator / Authy 均可）里每30秒变化的6位码，密码泄露也登不进来。
        每个管理员（含员工子账号）各自绑定自己的手机。
      </p>

      {status === null && <p className="text-sm text-gray-400 mt-3">加载中...</p>}

      {status && !status.enabled && !setup && (
        <div className="mt-3 space-y-3 max-w-md">
          <p className="text-sm"><b>当前状态：未启用</b>（登录仅需密码）</p>
          {status.pending && (
            <p className="text-sm text-amber-700">有一次未完成的绑定（未确认，不影响登录）。重新生成密钥会覆盖它。</p>)}
          <input type="password" autoComplete="current-password" className={input}
            placeholder="输入当前登录密码，开始绑定" value={password}
            onChange={e => setPassword(e.target.value)} />
          <button type="button" disabled={busy || !password} onClick={startSetup}
            className="bg-black text-white font-black rounded-full px-6 py-3 disabled:opacity-50">
            {busy ? "处理中..." : "启用双重验证"}</button>
        </div>
      )}

      {setup && (
        <div className="mt-4 space-y-4 max-w-2xl">
          <ol className="text-sm space-y-3 list-none">
            <li><b>第1步：</b>手机打开验证器App，点「+」→「输入设置密钥 / 手动输入」，
              账户名填你的邮箱，密钥填下面这串（类型选「基于时间」）：
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <code className="bg-cream border rounded-xl px-4 py-3 font-black tracking-widest break-all">{grouped(setup.secret)}</code>
                <button type="button" onClick={() => copy(setup.secret, "secret")} className="text-sm font-bold text-brand">
                  {copied === "secret" ? "已复制 ✓" : "复制密钥"}</button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                在手机浏览器打开本页时，也可点 <a className="text-brand font-bold underline" href={setup.otpauthUri}>此链接</a> 直接唤起验证器App添加。
                密钥只显示这一次，不要截图发给任何人。</p>
            </li>
            <li><b>第2步：保存恢复码（非常重要）。</b>手机丢了/换机没迁移时，登录页可用恢复码代替验证码，
              每个只能用一次。请抄在纸上或存进密码管理器，不要只存在这台电脑里：
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                {setup.recoveryCodes.map(c => (
                  <code key={c} className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-center font-black tracking-wider">{c}</code>))}
              </div>
              <button type="button" onClick={() => copy(setup.recoveryCodes.join("\n"), "recovery")} className="text-sm font-bold text-brand mt-2">
                {copied === "recovery" ? "已复制 ✓" : "复制全部恢复码"}</button>
            </li>
            <li><b>第3步：</b>输入验证器App里 PEIRUMAN 当前显示的6位码，确认绑定无误后才正式启用
              （确认前登录方式不变，不会被锁住）：
              <div className="flex flex-wrap gap-2 mt-2">
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                  className="border rounded-xl px-4 py-3 w-44 text-center text-lg font-black tracking-[0.3em]"
                  placeholder="000000" value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
                <button type="button" disabled={busy || code.length !== 6} onClick={confirmSetup}
                  className="bg-black text-white font-black rounded-full px-6 py-3 disabled:opacity-50">
                  {busy ? "确认中..." : "确认启用"}</button>
                <button type="button" disabled={busy} onClick={cancel}
                  className="border font-bold rounded-full px-6 py-3">取消绑定</button>
              </div>
            </li>
          </ol>
        </div>
      )}

      {status?.enabled && !setup && (
        <div className="mt-3 space-y-3 max-w-md">
          <p className="text-sm">
            <b className="text-green-700">当前状态：已启用 ✅</b>
            {status.createdAt && <span className="text-gray-500">（绑定于 {new Date(status.createdAt).toLocaleString("zh-CN", { timeZone: "America/Sao_Paulo" })}）</span>}
          </p>
          <p className="text-sm text-gray-600">
            剩余恢复码：<b>{status.recoveryLeft}</b> 个。用完或手机丢失时，请先停用再重新绑定生成新的。
            换手机前请在验证器App里迁移账号，或先停用、换机后再绑定。</p>
          {!showDisable ? (
            <button type="button" onClick={() => setShowDisable(true)}
              className="border border-red-300 text-red-600 font-black rounded-full px-6 py-3">停用双重验证</button>
          ) : (
            <div className="space-y-3">
              <input type="password" autoComplete="current-password" className={input}
                placeholder="登录密码" value={disablePassword}
                onChange={e => setDisablePassword(e.target.value)} />
              <input autoComplete="one-time-code" className={input}
                placeholder="当前6位验证码（或一个恢复码）" value={disableCode}
                onChange={e => setDisableCode(e.target.value)} />
              <div className="flex gap-2 flex-wrap">
                <button type="button" disabled={busy || !disablePassword || !disableCode} onClick={disable}
                  className="bg-red-600 text-white font-black rounded-full px-6 py-3 disabled:opacity-50">
                  {busy ? "处理中..." : "确认停用"}</button>
                <button type="button" onClick={() => setShowDisable(false)}
                  className="border font-bold rounded-full px-6 py-3">取消</button>
              </div>
            </div>
          )}
        </div>
      )}

      {msg && <p className={`mt-3 text-sm font-bold ${ok ? "text-green-700" : "text-red-600"}`}>{msg}</p>}
    </section>
  );
}
