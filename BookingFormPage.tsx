import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Feedback, PageHeading } from "../components/Feedback";
import { api, allResults, errorMessage } from "../services/api";
import type { Agent, BookingStatus, Client, Service, Tour } from "../types/api";
import { useAuth } from "../services/AuthContext";
import { agentDisplayName, canonicalAgentId, consolidatedAgents } from "../utils/agentIdentity";
import { useText, localeFor } from "../i18n";
import { useTranslation } from "react-i18next";

const statuses: BookingStatus[] = ["Draft", "Awaiting payment", "Confirmed", "Completed", "Cancelled"];
type ServiceRow = { serviceId: number; quantity: number; priceAtBooking?: number };

export function BookingFormPage() {
  const tx = useText();
  const { i18n } = useTranslation();
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [tourId, setTourId] = useState("");
  const [travelers, setTravelers] = useState(1);
  const [clientId, setClientId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [departure, setDeparture] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [status, setStatus] = useState<BookingStatus>("Draft");
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const selectedTour = tours.find((tour) => tour.id === Number(tourId));
  const includedServices = selectedTour?.tour_services.filter((item) => item.role === "included") ?? [];
  const allowedStatuses = user?.role === "agent"
    ? (editing && status === "Awaiting payment" ? ["Awaiting payment"] : ["Draft", "Awaiting payment"])
    : statuses;
  const total = useMemo(() => rows.reduce((sum, row) => {
    const service = services.find((item) => item.service_id === row.serviceId);
    return sum + Number(row.priceAtBooking ?? service?.base_price ?? 0) * row.quantity;
  }, 0) + includedServices.reduce((sum, item) => sum + Number(item.base_price) * (item.per_person ? travelers : 1), 0), [rows, services, includedServices, travelers]);

  useEffect(() => {
    Promise.all([
      allResults((page) => api.clients({ page })),
      allResults((page) => api.agents({ page })),
      allResults((page) => api.services(page)),
      allResults((page) => api.tours({ page })),
      id ? api.booking(Number(id)) : Promise.resolve(null),
    ]).then(([clientRows, agentRows, serviceRows, tourRows, booking]) => {
      setClients(clientRows);
      setAgents(consolidatedAgents(agentRows));
      if (agentRows.length === 1) setAgentId(String(agentRows[0].agent_id));
      setServices(serviceRows);
      setTours(tourRows);
      if (booking) {
        setClientId(String(booking.client));
        setAgentId(String(canonicalAgentId(booking.agent, agentRows)));
        setDeparture(booking.departure_date);
        setReturnDate(booking.return_date);
        setStatus(booking.status);
        setTourId(booking.tour ? String(booking.tour) : "");
        setTravelers(booking.travelers);
        setRows(booking.service_items.map((item) => ({ serviceId: item.service, quantity: item.quantity, priceAtBooking: Number(item.price_at_booking) })));
      } else if (searchParams.get("tour")) {
        const chosen = tourRows.find((tour) => tour.id === Number(searchParams.get("tour")));
        if (chosen) {
          setTourId(String(chosen.id)); setDeparture(chosen.departure_date); setReturnDate(chosen.return_date);
        }
      }
    }).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
  }, [id, searchParams]);

  const linkedServices = selectedTour?.tour_services ?? [];
  const availableServiceIds = new Set(linkedServices.filter((item) => item.role !== "included").map((item) => item.service));
  const hotelServices = linkedServices.filter((item) => item.role === "hotel_option");
  const optionalServices = linkedServices.filter((item) => item.role === "optional");

  function addService() {
    const available = services.find((item) => availableServiceIds.has(item.service_id) && !rows.some((row) => row.serviceId === item.service_id));
    if (available) setRows((current) => [...current, { serviceId: available.service_id, quantity: 1 }]);
  }

  function changeService(index: number, serviceIdValue: string) {
    const serviceId = Number(serviceIdValue);
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { serviceId, quantity: row.quantity } : row));
  }

  function changeQuantity(index: number, quantity: number) {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: Math.max(1, quantity) } : row));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const body = {
        client: Number(clientId),
        agent: Number(agentId),
        departure_date: departure,
        return_date: returnDate,
        status,
        ...(selectedTour ? { tour: selectedTour.id, travelers } : {}),
        items: rows.map((row) => ({ service: row.serviceId, quantity: row.quantity })),
      };
      await api.saveBooking(body, id ? Number(id) : undefined);
      navigate("/bookings", { replace: true });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageHeading title={editing ? tx("pages.bookings.editTitle") : tx("pages.bookings.newTitle")} description={tx("pages.bookings.descriptionForm")} />
    <section className="panel form-panel">
      {loading ? <div className="loading-panel">{tx("pages.bookings.loadingDetails")}</div> : <form className="form-grid" onSubmit={submit}>
        {error && <div className="form-span"><Feedback>{error}</Feedback></div>}
        <label className="field"><span>{tx("pages.bookings.clientRequired")}</span><select required value={clientId} onChange={(event) => setClientId(event.target.value)}><option value="">{tx("pages.bookings.selectClient")}</option>{clients.map((client) => <option key={client.client_id} value={client.client_id}>{client.full_name} · {client.phone}</option>)}</select></label>
        <label className="field"><span>{tx("pages.bookings.agentRequired")}</span><select required value={agentId} onChange={(event) => setAgentId(event.target.value)}><option value="">{tx("pages.bookings.selectAgent")}</option>{agents.filter((agent) => agent.is_active || String(agent.agent_id) === agentId).map((agent) => <option key={agent.agent_id} value={agent.agent_id}>{agentDisplayName(agent.full_name)}{agent.is_active ? "" : tx("common.inactive")}</option>)}</select></label>
        <label className="field form-span"><span>{tx("pages.bookings.tourRequired")}</span><select required={!editing || Boolean(selectedTour)} value={tourId} onChange={(event) => { setTourId(event.target.value); setRows([]); const t = tours.find((item) => item.id === Number(event.target.value)); setDeparture(t?.departure_date ?? ""); setReturnDate(t?.return_date ?? ""); }}><option value="">{tx("pages.bookings.selectTour")}</option>{tours.map((tour) => <option key={tour.id} value={tour.id} disabled={!tour.seats_left && tour.id !== selectedTour?.id}>{tx("pages.bookings.tourOption", { name: tour.name, date: tour.departure_date, count: tour.seats_left })}</option>)}</select></label>
        <div className="field"><span>{tx("common.labels.departureDate")}</span><input type="date" readOnly required value={departure} /></div>
        <div className="field"><span>{tx("common.labels.returnDate")}</span><input type="date" readOnly required value={returnDate} /></div>
        <label className="field"><span>{tx("pages.bookings.travelers")}</span><input type="number" min="1" max={selectedTour?.seats_left ?? undefined} required value={travelers} onChange={(event) => setTravelers(Math.max(1, Number(event.target.value)))} /></label>
        {selectedTour && <div className="field form-span"><span>Included in this tour</span>{includedServices.map((item) => <p key={item.service}>{item.service_name} · {item.per_person ? tx("pages.bookings.forTravelers", { count: travelers }) : tx("pages.bookings.perBooking")}</p>)}</div>}
        {selectedTour && hotelServices.length > 0 && <fieldset className="field form-span"><legend>{tx("pages.bookings.chooseHotel")}</legend>{hotelServices.map((item) => <label className="choice-row" key={item.service}><input type="radio" name="hotel" checked={rows.some((row) => row.serviceId === item.service)} onChange={() => setRows((prev) => [...prev.filter((row) => !hotelServices.some((hotel) => hotel.service === row.serviceId)), { serviceId: item.service, quantity: 1 }])} />{item.service_name} · {item.base_price} KZT</label>)}</fieldset>}
        <div className="field form-span"><div className="field-heading"><span>{tx("pages.bookings.extras")}</span></div>
          {optionalServices.map((item) => <label className="choice-row" key={item.service}><input type="checkbox" checked={rows.some((row) => row.serviceId === item.service)} onChange={(event) => setRows((prev) => event.target.checked ? [...prev, { serviceId: item.service, quantity: 1 }] : prev.filter((row) => row.serviceId !== item.service))} />{item.service_name} · {item.base_price} KZT</label>)}
          {selectedTour && hotelServices.length === 0 && <p className="muted">{tx("pages.bookings.noHotels")}</p>}
          {!selectedTour && <div className="field-heading"><span>{tx("pages.bookings.legacyServices")}</span><button className="button button-secondary button-small" type="button" onClick={addService} disabled={!services.some((service) => !rows.some((row) => row.serviceId === service.service_id))}>{tx("pages.bookings.addService")}</button></div>}
          {rows.length ? <div className="service-rows">{rows.map((row, index) => {
            const selected = services.find((item) => item.service_id === row.serviceId);
            const lineTotal = Number(row.priceAtBooking ?? selected?.base_price ?? 0) * row.quantity;
            return <div className="service-row" key={`${row.serviceId}-${index}`}>
              <select aria-label={tx("common.labels.service")} value={row.serviceId} onChange={(event) => changeService(index, event.target.value)}>{services.filter((item) => (selectedTour ? availableServiceIds.has(item.service_id) : true) && (item.service_id === row.serviceId || !rows.some((other, otherIndex) => otherIndex !== index && other.serviceId === item.service_id))).map((item) => <option key={item.service_id} value={item.service_id}>{item.name} · {item.type}</option>)}</select>
              <label className="quantity-field"><span className="sr-only">{tx("common.labels.quantity")}</span><input type="number" min="1" value={row.quantity} onChange={(event) => changeQuantity(index, Number(event.target.value))} /></label>
              <span className="service-price">{new Intl.NumberFormat(localeFor(i18n.language), { style: "currency", currency: "KZT", maximumFractionDigits: 0 }).format(lineTotal)}</span>
              <button type="button" className="icon-button text-danger" aria-label={tx("pages.bookings.removeService")} onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>×</button>
            </div>;
          })}</div> : <p className="muted no-services">{tx("pages.bookings.noServices")}</p>}
          <div className="total-row"><span>{tx("pages.bookings.totalPrice")}</span><strong>{new Intl.NumberFormat(localeFor(i18n.language), { style: "currency", currency: "KZT", maximumFractionDigits: 0 }).format(total)}</strong></div>
        </div>
        <label className="field"><span>{tx("pages.bookings.statusRequired")}</span><select value={status} onChange={(event) => setStatus(event.target.value as BookingStatus)}>{allowedStatuses.map((item) => <option key={item} value={item}>{tx(`common.status.${item}`)}</option>)}</select></label>
        <div className="form-actions form-span"><Link className="button button-secondary" to="/bookings">{tx("common.actions.cancel")}</Link><button className="button button-primary" disabled={saving}>{saving ? tx("common.actions.saving") : tx("pages.bookings.save")}</button></div>
      </form>}
    </section>
  </>;
}
