import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { Feedback } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { errorMessage } from "../services/api";
import { useAuth } from "../services/AuthContext";
import { useText } from "../i18n";
import { LanguageSwitcher } from "../components/LanguageSwitcher";

export function LoginPage() {
  const tx = useText();
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await signIn(username, password);
      navigate("/dashboard", { replace: true });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card">
        <LanguageSwitcher className="login-language-switcher" />
        <div className="brand login-brand"><span className="brand-mark"><Icon name="plane" size={20} /></span><span>TravelCRM</span></div>
        <div className="login-heading"><h1>{tx("auth.login.title")}</h1><p>{tx("auth.login.tagline")}</p></div>
        <form className="form-stack" onSubmit={submit}>
          {error && <Feedback>{error}</Feedback>}
          <label className="field">
            <span>{tx("auth.login.username")}</span>
            <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder={tx("auth.login.usernamePlaceholder")} required />
          </label>
          <label className="field">
            <span>{tx("common.labels.password")}</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={tx("auth.login.passwordPlaceholder")} required />
          </label>
          <button className="button button-primary button-wide" disabled={saving}>{saving ? tx("auth.login.signingIn") : tx("common.actions.signIn")}</button>
        </form>
        <p className="muted"><Link to="/forgot-password">{tx("auth.login.forgot")}</Link> · <Link to="/register">{tx("auth.login.register")}</Link></p>
      </section>
    </main>
  );
}
