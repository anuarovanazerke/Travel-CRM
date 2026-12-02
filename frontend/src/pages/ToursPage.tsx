import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Feedback, PageHeading } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { allResults, api, errorMessage } from "../services/api";
import type { Tour } from "../types/api";
import { TourPhoto } from "../components/TourPhoto";
import { useAuth } from "../services/AuthContext";
import { localeFor, useText } from "../i18n";

type SortMode = "departure" | "name" | "price";
const money = (value: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
const tourDuration = (tour: Tour) => Math.max(0, Math.round((Date.parse(`${tour.return_date}T12:00:00`) - Date.parse(`${tour.departure_date}T12:00:00`)) / 86400000));
const tourStartingPrice = (tour: Tour) => {
  const included = tour.tour_services.filter((item) => item.role === "included").reduce((sum, item) => sum + Number(item.base_price), 0);
  const hotels = tour.tour_services.filter((item) => item.role === "hotel_option").map((item) => Number(item.base_price));
  return included + (hotels.length ? Math.min(...hotels) : 0);
};

export function ToursPage() {
  const tx = useText();
  const { i18n } = useTranslation();
  const locale = localeFor(i18n.language);
  const { user } = useAuth();
  const manager = user?.role === "manager" || user?.role === "admin" || user?.is_staff;
  const [tours, setTours] = useState<Tour[]>([]);
  const [search, setSearch] = useState("");
  const [destination, setDestination] = useState("");
  const [sort, setSort] = useState<SortMode>("departure");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    allResults((page) => api.tours({ page }))
      .then(setTours).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
  }, []);
  const destinations = [...new Set(tours.map((tour) => tour.destination))].sort();
  const shownTours = useMemo(() => tours.filter((tour) => {
    const matchesDestination = !destination || tour.destination === destination;
    const term = search.trim().toLocaleLowerCase();
    return matchesDestination && (!term || `${tour.name} ${tour.destination} ${tour.country}`.toLocaleLowerCase().includes(term));
  }).sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "price" ? tourStartingPrice(a) - tourStartingPrice(b) : a.departure_date.localeCompare(b.departure_date)), [tours, destination, search, sort]);
  return <>
    <PageHeading title={tx("pages.tours.title")} description={tx("pages.tours.description")} action={manager ? <Link className="button button-primary" to="/tours/new">{tx("common.actions.newTour")}</Link> : undefined} />
    {error && <Feedback>{error}</Feedback>}
    <section className="tour-catalog" aria-label={tx("pages.tours.catalog")}>
      <div className="tour-toolbar">
        <label className="search-field tour-search"><span className="sr-only">{tx("pages.tours.searchLabel")}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tx("pages.tours.searchPlaceholder")} /><Icon name="search" /></label>
        <label className="filter-field"><span className="sr-only">{tx("pages.tours.destination")}</span><select value={destination} onChange={(event) => setDestination(event.target.value)}><option value="">{tx("pages.tours.allDestinations")}</option>{destinations.map((place) => <option key={place} value={place}>{tx("pages.tours.destinationOption", { place })}</option>)}</select></label>
        <label className="filter-field"><span className="sr-only">{tx("pages.tours.sortLabel")}</span><select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}><option value="departure">{tx("pages.tours.sortDeparture")}</option><option value="name">{tx("pages.tours.sortName")}</option><option value="price">{tx("pages.tours.sortPrice")}</option></select></label>
        <span className="tour-result-count">{loading ? "" : tx("pages.tours.tourCount", { count: shownTours.length })}</span>
      </div>
      {loading ? <div className="tour-grid" aria-label={tx("pages.tours.loading")}>{Array.from({ length: 8 }, (_, index) => <div className="tour-card tour-skeleton" key={index}><div className="tour-skeleton-photo"/><div className="tour-skeleton-body"><i/><i/><i/><i/><i/></div></div>)}</div> : shownTours.length ? <div className="tour-grid">{shownTours.map((tour) => {
        const soldOut = tour.seats_left <= 0;
        const availability = soldOut ? "sold-out" : tour.seats_left <= 3 ? "low" : "available";
        const badge = soldOut ? tx("pages.tours.soldOut") : tx("pages.tours.seatsLeft", { left: tour.seats_left, total: tour.seats_total });
        return <article className="tour-card" key={tour.id}>
          <div className="tour-card-media"><TourPhoto tour={tour} className="tour-card-photo"/><span className={`tour-seats-badge tour-seats-${availability}`}>{badge}</span></div>
          <div className="tour-card-body"><h2>{tour.name}</h2><p className="tour-card-destination">{tour.destination}{tour.country ? `, ${tour.country}` : ""}</p>
            <p className="tour-card-dates">{new Date(`${tour.departure_date}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" })} – {new Date(`${tour.return_date}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })} · {tx("pages.tours.nights", { count: tourDuration(tour) })}</p>
            <p className="tour-card-price">{tx("pages.tours.fromPrice", { price: money(tourStartingPrice(tour), locale) })}</p>
            <div className="tour-actions"><Link aria-disabled={soldOut} className={`button button-primary button-wide${soldOut ? " tour-details-disabled" : ""}`} to={`/tours/${tour.id}`} onClick={(event) => { if (soldOut) event.preventDefault(); }}>{tx("pages.tours.viewDetails")}</Link>{manager && <Link className="tour-edit-link" to={`/tours/${tour.id}/edit`}>{tx("pages.tours.edit")}</Link>}</div>
          </div>
        </article>;
      })}</div> : <div className="empty-state">{tx("pages.tours.empty")}</div>}
    </section>
  </>;
}
