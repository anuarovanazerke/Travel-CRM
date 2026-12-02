import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Feedback, PageHeading } from "../components/Feedback";
import { TourPhoto } from "../components/TourPhoto";
import { api, errorMessage } from "../services/api";
import { useAuth } from "../services/AuthContext";
import type { Tour } from "../types/api";
import { useText } from "../i18n";
import { useTranslation } from "react-i18next";

export function TourDetailPage() {
  const tx = useText();
  const { i18n } = useTranslation();
  const { id } = useParams(); const { user } = useAuth(); const [tour, setTour] = useState<Tour | null>(null); const [error, setError] = useState("");
  useEffect(() => { if (id) api.tour(Number(id)).then(setTour).catch((reason) => setError(errorMessage(reason))); }, [id]);
  if (error) return <Feedback>{error}</Feedback>;
  if (!tour) return <div className="panel loading-panel">{tx("pages.tours.loadingTour")}</div>;
  const manager = user?.role === "manager" || user?.role === "admin" || user?.is_staff;
  return <>
    <PageHeading title={tour.name} description={`${tour.destination}${tour.country ? `, ${tour.country}` : ""} · ${new Date(`${tour.departure_date}T12:00:00`).toLocaleDateString(i18n.language, { dateStyle: "medium" })} – ${new Date(`${tour.return_date}T12:00:00`).toLocaleDateString(i18n.language, { dateStyle: "medium" })}`} action={manager ? <Link className="button button-secondary" to={`/tours/${tour.id}/edit`}>{tx("pages.tours.editTour")}</Link> : undefined} />
    <section className="panel tour-detail"><TourPhoto tour={tour} /><p>{tour.description}</p><p className={tour.seats_left <= 3 ? "seats-low" : "seats-count"}>{tour.seats_left ? tx("pages.tours.seatsLeft", { left: tour.seats_left, total: tour.seats_total }) : tx("pages.tours.soldOut")}</p>
      <h2>{tx("pages.tours.included")}</h2><ul>{tour.tour_services.filter((item) => item.role === "included").map((item) => <li key={item.service}>{item.service_name}</li>)}</ul>
      <h2>{tx("pages.tours.hotels")}</h2><ul>{tour.tour_services.filter((item) => item.role === "hotel_option").map((item) => <li key={item.service}>{item.service_name}</li>)}</ul>
      <h2>{tx("pages.tours.extras")}</h2><ul>{tour.tour_services.filter((item) => item.role === "optional").map((item) => <li key={item.service}>{item.service_name}</li>)}</ul>
      <div className="form-actions"><Link className="button button-secondary" to="/tours">{tx("pages.tours.allTours")}</Link>{Boolean(tour.seats_left) && <Link className="button button-primary" to={`/bookings/new?tour=${tour.id}`}>{tx("pages.tours.book")}</Link>}</div>
    </section>
  </>;
}
