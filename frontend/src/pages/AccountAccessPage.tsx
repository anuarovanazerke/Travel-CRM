import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Feedback } from "../components/Feedback";
import { api, errorMessage } from "../services/api";
import { useText } from "../i18n";
import { LanguageSwitcher } from "../components/LanguageSwitcher";

type Mode = "register" | "forgot" | "reset";
export function AccountAccessPage({ mode }: { mode: Mode }) {
  const tx = useText();
  const [params] = useSearchParams();
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const [debugLink, setDebugLink] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage(""); setSaving(true);
    try {
      if (mode === "register" && password !== confirm) throw new Error(tx("auth.access.passwordMismatch"));
      const result = mode === "register" ? await api.register(name, email, password) : mode === "forgot" ? await api.requestPasswordReset(email) : await api.confirmPasswordReset(params.get("token") ?? "", password);
      setMessage(result.detail); setDebugLink("debug_reset_link" in result ? String(result.debug_reset_link ?? "") : "");
    } catch (reason) { setError(errorMessage(reason)); } finally { setSaving(false); }
  }
  const title = mode === "register" ? tx("auth.access.registerTitle") : mode === "forgot" ? tx("auth.access.forgotTitle") : tx("auth.access.resetTitle");
  const description = mode === "register" ? tx("auth.access.registerDescription") : mode === "forgot" ? tx("auth.access.forgotDescription") : tx("auth.access.resetDescription");
  return <main className="login-screen"><section className="login-card"><LanguageSwitcher className="login-language-switcher" /><div className="login-heading"><h1>{title}</h1><p>{description}</p></div>
    <form className="form-stack" onSubmit={submit}>{error && <Feedback>{error}</Feedback>}{message && <Feedback>{message}</Feedback>}
      {mode === "register" && <label className="field"><span>{tx("auth.access.fullName")}</span><input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>}
      {mode !== "reset" && <label className="field"><span>{tx("auth.access.email")}</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
      {mode !== "forgot" && <label className="field"><span>{tx("auth.access.password")}</span><input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
      {mode === "register" && <label className="field"><span>{tx("auth.access.confirmPassword")}</span><input type="password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>}
      <button className="button button-primary button-wide" disabled={saving}>{saving ? tx("auth.access.pleaseWait") : tx("common.actions.continue")}</button>
    </form>{debugLink && <p>{tx("auth.access.developmentLink")} <a href={debugLink}>{tx("auth.access.resetPassword")}</a></p>}<p className="muted"><Link to="/login">{tx("auth.access.backToSignIn")}</Link></p>
  </section></main>;
}
