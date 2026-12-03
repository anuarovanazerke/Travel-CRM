import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Feedback, PageHeading } from "../components/Feedback";
import { api, errorMessage } from "../services/api";
import type { Client } from "../types/api";
import { useText } from "../i18n";

const sources: Client["source"][] = ["Phone", "Instagram", "WhatsApp", "Walk-in"];

export function ClientFormPage() {
  const t = useText();
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState<Client["source"]>("Phone");
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    api.client(Number(id)).then((client) => {
      setName(client.full_name);
      setPhone(client.phone);
      setEmail(client.email ?? "");
      setSource(client.source);
    }).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
  }, [id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const data = { full_name: name.trim(), phone: phone.trim(), email: email.trim() || null, source };
    try {
      if (id) await api.updateClient(Number(id), data);
      else await api.createClient(data);
      navigate("/clients", { replace: true });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageHeading title={editing ? t("pages.clientForm.editTitle") : t("pages.clientForm.newTitle")} description={t("pages.clientForm.description")} />
    <section className="panel form-panel">
      {loading ? <div className="loading-panel">{t("pages.clientForm.loading")}</div> : <form className="form-grid" onSubmit={submit}>
        {error && <div className="form-span"><Feedback>{error}</Feedback></div>}
        <label className="field"><span>{t("pages.clientForm.fullName")}</span><input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder={t("pages.clientForm.fullNamePlaceholder")} /></label>
        <label className="field"><span>{t("pages.clientForm.phone")}</span><input required maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder={t("pages.clientForm.phonePlaceholder")} /></label>
        <label className="field"><span>{t("pages.clientForm.email")}</span><input type="email" maxLength={100} value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("pages.clientForm.emailPlaceholder")} /></label>
        <label className="field"><span>{t("pages.clientForm.source")}</span><select value={source} onChange={(event) => setSource(event.target.value as Client["source"])}>{sources.map((item) => <option key={item} value={item}>{t(`common.sourceValues.${item}`)}</option>)}</select></label>
        <div className="form-actions form-span"><Link className="button button-secondary" to="/clients">{t("common.actions.cancel")}</Link><button className="button button-primary" disabled={saving}>{saving ? t("pages.clientForm.saving") : t("pages.clientForm.save")}</button></div>
      </form>}
    </section>
  </>;
}
