import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Feedback, PageHeading } from "../components/Feedback";
import { allResults, api, errorMessage } from "../services/api";
import { useAuth } from "../services/AuthContext";
import type { Service, TourService } from "../types/api";
import { useText } from "../i18n";

type LinkRole = TourService["role"];
function isHttpUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; }
}

export function TourEditPage() {
  const tx = useText();
  const { id } = useParams(); const editing = Boolean(id); const navigate = useNavigate(); const { user } = useAuth();
  const [services, setServices] = useState<Service[]>([]); const [name, setName] = useState(""); const [destination, setDestination] = useState(""); const [country, setCountry] = useState("");
  const [description, setDescription] = useState(""); const [departure, setDeparture] = useState(""); const [returnDate, setReturnDate] = useState(""); const [seats, setSeats] = useState(10);
  const [imageUrl, setImageUrl] = useState(""); const [imageFailed, setImageFailed] = useState(false); const [links, setLinks] = useState<Record<number, LinkRole>>({});
  const [storedImagePath, setStoredImagePath] = useState(""); const [storedImageSrc, setStoredImageSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  const manager = user?.role === "manager" || user?.role === "admin" || user?.is_staff;
  useEffect(() => {
    Promise.all([allResults((page) => api.services(page)), id ? api.tour(Number(id)) : Promise.resolve(null)]).then(([rows, tour]) => {
      setServices(rows);
      if (tour) {
        setName(tour.name); setDestination(tour.destination); setCountry(tour.country); setDescription(tour.description); setDeparture(tour.departure_date); setReturnDate(tour.return_date); setSeats(tour.seats_total); setImageUrl(/^https?:\/\//i.test(tour.image_path) ? tour.image_path : ""); setStoredImagePath(/^https?:\/\//i.test(tour.image_path) ? "" : tour.image_path); setStoredImageSrc(/^https?:\/\//i.test(tour.image_path) ? null : tour.image_src);
        setLinks(Object.fromEntries(tour.tour_services.map((link) => [link.service, link.role])));
      }
    }).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
  }, [id]);
  useEffect(() => setImageFailed(false), [imageUrl]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    const photo = imageUrl.trim();
    if (photo && !isHttpUrl(photo)) { setError(tx("pages.tours.photoError")); return; }
    setSaving(true);
    try {
      const payload = { name: name.trim(), destination: destination.trim(), country: country.trim(), description: description.trim(), departure_date: departure, return_date: returnDate, seats_total: seats, image_path: photo || storedImagePath, service_links: Object.entries(links).map(([service, role]) => ({ service: Number(service), role })) };
      const result = id ? await api.updateTour(Number(id), payload) : await api.createTour(payload);
      navigate(`/tours/${result.id}`, { replace: true });
    } catch (reason) { setError(errorMessage(reason)); } finally { setSaving(false); }
  }

  if (!manager) return <><PageHeading title={tx("pages.tours.accessTitle")} /><Feedback>{tx("pages.tours.accessDenied")}</Feedback></>;
  return <>
    <PageHeading title={editing ? tx("pages.tours.editTour") : tx("pages.tours.newTour")} description={tx("pages.tours.formDescription")} />
    <section className="panel form-panel">{loading ? <div className="loading-panel">{tx("pages.tours.loadingTour")}</div> : <form className="form-grid" onSubmit={(event) => void submit(event)}>
      {error && <div className="form-span"><Feedback>{error}</Feedback></div>}
      <label className="field"><span>{tx("pages.tours.tourName")}</span><input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="field"><span>{tx("pages.tours.destinationRequired")}</span><input required maxLength={100} value={destination} onChange={(event) => setDestination(event.target.value)} /></label>
      <label className="field"><span>{tx("pages.tours.country")}</span><input maxLength={100} value={country} onChange={(event) => setCountry(event.target.value)} /></label>
      <label className="field"><span>{tx("pages.tours.seats")}</span><input type="number" min="1" required value={seats} onChange={(event) => setSeats(Math.max(1, Number(event.target.value)))} /></label>
      <label className="field"><span>{tx("pages.tours.departure")}</span><input type="date" required value={departure} onChange={(event) => setDeparture(event.target.value)} /></label>
      <label className="field"><span>{tx("pages.tours.return")}</span><input type="date" required min={departure || undefined} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} /></label>
      <label className="field form-span"><span>{tx("pages.tours.descriptionField")}</span><textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <label className="field form-span"><span>{tx("pages.tours.photoUrl")}</span><input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://…" aria-describedby="photo-url-help" /><small id="photo-url-help">{tx("pages.tours.photoHelp")}</small></label>
      {imageUrl && !isHttpUrl(imageUrl) ? <p className="form-span text-danger">{tx("pages.tours.photoError")}</p> : null}
      {((isHttpUrl(imageUrl) && !imageFailed) || (!imageUrl && storedImageSrc && !imageFailed)) ? <img className="tour-photo form-span" src={isHttpUrl(imageUrl) ? imageUrl : storedImageSrc ?? undefined} alt={`${name || "Tour"} in ${destination || "destination"}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} /> : <div className="tour-photo tour-photo-placeholder form-span" role="img" aria-label={`${name || "Tour"} in ${destination || "destination"}`}><span>{destination || tx("pages.tours.preview")}</span></div>}
      {(imageUrl || storedImagePath) && <button type="button" className="button button-secondary form-span" onClick={() => { setImageUrl(""); setStoredImagePath(""); setStoredImageSrc(null); setImageFailed(false); }}>{tx("common.actions.removePhoto")}</button>}
      <fieldset className="field form-span service-link-editor"><legend>{tx("pages.tours.servicesLegend")}</legend><p className="muted">{tx("pages.tours.servicesHelp")}</p>{services.map((service) => <label className="service-link-row" key={service.service_id}><span>{service.name} · {service.type}</span><select aria-label={`${tx("pages.tours.servicesLegend")}: ${service.name}`} value={links[service.service_id] ?? ""} onChange={(event) => setLinks((current) => { const next = { ...current }; if (event.target.value) next[service.service_id] = event.target.value as LinkRole; else delete next[service.service_id]; return next; })}><option value="">{tx("pages.tours.notOnTour")}</option><option value="included">{tx("pages.tours.includedRole")}</option><option value="hotel_option">{tx("pages.tours.hotelRole")}</option><option value="optional">{tx("pages.tours.optionalRole")}</option></select></label>)}</fieldset>
      <div className="form-actions form-span"><Link className="button button-secondary" to={editing ? `/tours/${id}` : "/tours"}>{tx("common.actions.cancel")}</Link><button className="button button-primary" disabled={saving}>{saving ? tx("pages.tours.saving") : tx("pages.tours.saveTour")}</button></div>
    </form>}</section>
  </>;
}
