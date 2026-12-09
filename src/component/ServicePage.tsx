import { useEffect, useMemo, useState } from "react";
import {
  defaultServicePresenterFactory,
  type ServicePresenterFactory,
} from "../presenter/ServicePresenter";
import type { AppointmentSlot, ServiceListing, Session } from "../model/types";
import { useSupabaseConnection } from "./userInfo/UserInfoHooks";
import { formatCurrency } from "./formatters";

type SessionListing = { service: ServiceListing; session: Session };

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatTime(value: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

function MonthCalendar({
  month,
  itemsByDate,
  itemLabel,
  selectedDate,
  onSelect,
}: {
  month: Date;
  itemsByDate: Map<string, number>;
  itemLabel: "session" | "appointment time";
  selectedDate: string;
  onSelect: (date: string) => void;
}) {
  const firstWeekday = new Date(
    month.getFullYear(),
    month.getMonth(),
    1,
  ).getDay();
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const cells: Array<Date | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1),
    ),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(month);

  return (
    <section className="month-calendar" aria-label={monthLabel}>
      <h3>{monthLabel}</h3>
      <div className="calendar-weekdays" aria-hidden="true">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-days">
        {cells.map((date, index) => {
          if (!date)
            return (
              <span className="calendar-day empty" key={`empty-${index}`} />
            );
          const key = dateKey(date);
          const itemCount = itemsByDate.get(key) ?? 0;
          const available = itemCount > 0;
          return (
            <button
              className={`calendar-day${available ? " available" : ""}${key === selectedDate ? " selected" : ""}`}
              key={key}
              type="button"
              disabled={!available}
              aria-label={`${new Intl.DateTimeFormat("en-US", { dateStyle: "full" }).format(date)}${available ? `, ${itemCount} ${itemLabel}${itemCount === 1 ? "" : "s"}` : `, no ${itemLabel}s`}`}
              aria-pressed={key === selectedDate}
              onClick={() => onSelect(key)}
            >
              <span>{date.getDate()}</span>
              {available && <i aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p className="calendar-key">
        <i aria-hidden="true" /> Dates with {itemLabel}s
      </p>
    </section>
  );
}

export function ServicePage({
  presenterFactory = defaultServicePresenterFactory,
}: { presenterFactory?: ServicePresenterFactory } = {}) {
  const isSupabaseConfigured = useSupabaseConnection();
  const [services, setServices] = useState<ServiceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [bookingSession, setBookingSession] = useState<string | null>(null);
  const [chosenDate, setChosenDate] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [coachFilter, setCoachFilter] = useState("all");
  const [appointmentServiceId, setAppointmentServiceId] = useState("");
  const [appointmentSlots, setAppointmentSlots] = useState<AppointmentSlot[]>(
    [],
  );
  const [appointmentLoading, setAppointmentLoading] = useState(false);
  const presenter = useMemo(
    () =>
      presenterFactory({
        showLoading: setLoading,
        showServices: setServices,
        showError: setError,
        showNotice: setNotice,
        showBookingState: setBookingSession,
        showAppointmentSlots: setAppointmentSlots,
        showAppointmentLoading: setAppointmentLoading,
      }),
    [presenterFactory],
  );

  useEffect(() => presenter.initialize(), [presenter]);

  const months = useMemo(() => {
    const today = new Date();
    return [
      new Date(today.getFullYear(), today.getMonth(), 1),
      new Date(today.getFullYear(), today.getMonth() + 1, 1),
    ];
  }, []);
  const visibleMonthKeys = useMemo(
    () => new Set(months.map(monthKey)),
    [months],
  );
  const calendarFromDate = `${months[0].getFullYear()}-${String(months[0].getMonth() + 1).padStart(2, "0")}-01`;
  const calendarThroughDate = dateKey(
    new Date(months[1].getFullYear(), months[1].getMonth() + 1, 0),
  );
  const appointmentServices = useMemo(
    () => services.filter((service) => service.service_type === "appointment"),
    [services],
  );
  const appointmentService =
    appointmentServices.find(
      (service) => service.id === appointmentServiceId,
    ) ?? null;
  const groupServices = useMemo(
    () => services.filter((service) => service.service_type === "group_class"),
    [services],
  );
  const filteredAppointmentServices = useMemo(
    () =>
      appointmentServices.filter(
        (service) => coachFilter === "all" || service.coach_id === coachFilter,
      ),
    [appointmentServices, coachFilter],
  );
  const coaches = useMemo(() => {
    const uniqueCoaches = new Map<string, string>();
    services.forEach((service) =>
      uniqueCoaches.set(service.coach_id, service.coach_name || "Coach"),
    );
    return [...uniqueCoaches.entries()].sort((a, b) =>
      a[1].localeCompare(b[1]),
    );
  }, [services]);
  const filteredGroupServices = useMemo(
    () =>
      groupServices.filter(
        (service) => coachFilter === "all" || service.coach_id === coachFilter,
      ),
    [groupServices, coachFilter],
  );
  const filteredServices = useMemo(
    () =>
      groupServices.filter(
        (service) =>
          (serviceFilter === "all" || service.id === serviceFilter) &&
          (coachFilter === "all" || service.coach_id === coachFilter),
      ),
    [groupServices, serviceFilter, coachFilter],
  );
  const sessionsByDate = useMemo(() => {
    const grouped = new Map<string, SessionListing[]>();
    filteredServices.forEach((service) =>
      service.sessions.forEach((session) => {
        const startsAt = new Date(session.starts_at);
        if (!visibleMonthKeys.has(monthKey(startsAt))) return;
        const key = dateKey(startsAt);
        grouped.set(key, [...(grouped.get(key) ?? []), { service, session }]);
      }),
    );
    for (const listings of grouped.values())
      listings.sort((a, b) =>
        a.session.starts_at.localeCompare(b.session.starts_at),
      );
    return grouped;
  }, [filteredServices, visibleMonthKeys]);
  const appointmentSlotsByDate = useMemo(() => {
    const grouped = new Map<string, AppointmentSlot[]>();
    appointmentSlots.forEach((slot) =>
      grouped.set(slot.local_date, [
        ...(grouped.get(slot.local_date) ?? []),
        slot,
      ]),
    );
    for (const slots of grouped.values())
      slots.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return grouped;
  }, [appointmentSlots]);
  const currentItemsByDate = appointmentServiceId
    ? new Map(
        [...appointmentSlotsByDate].map(([date, slots]) => [
          date,
          slots.length,
        ]),
      )
    : new Map(
        [...sessionsByDate].map(([date, sessions]) => [date, sessions.length]),
      );
  const currentAvailableDates = [...currentItemsByDate.keys()].sort();
  const selectedDate =
    chosenDate && currentItemsByDate.has(chosenDate)
      ? chosenDate
      : (currentAvailableDates[0] ?? "");

  const selectedSessions = sessionsByDate.get(selectedDate) ?? [];
  const selectedAppointmentSlots =
    appointmentSlotsByDate.get(selectedDate) ?? [];
  const selectedDateLabel = selectedDate
    ? new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date(`${selectedDate}T12:00:00`))
    : "";

  const chooseAppointmentService = (serviceId: string) => {
    setChosenDate("");
    setAppointmentSlots([]);
    setAppointmentServiceId(serviceId);
    setServiceFilter("all");
    if (serviceId) {
      setAppointmentLoading(true);
      void presenter.loadAppointmentAvailability(
        serviceId,
        calendarFromDate,
        calendarThroughDate,
        true,
      );
    }
  };

  return (
    <>
      <section className="hero-section">
        <div className="hero-copy">
          <p className="eyebrow">Make space for your next step</p>
          <h1>
            <em>Wellness is personal,</em>
            <br />
            not universal
          </h1>
          <p className="hero-description">
            Explore movement and health coaching, then try a small change that
            fits the life you want to live.
          </p>
          <a className="button button-dark" href="#offerings">
            Explore our approach <span aria-hidden="true">↓</span>
          </a>
        </div>
        <div
          className="hero-art"
          aria-label="Abstract sunrise over a calm landscape"
          role="img"
        >
          <div className="sun" />
          <div className="hill hill-back" />
          <div className="hill hill-front" />
          <span className="art-caption">Begin where you are.</span>
        </div>
        <div className="hero-index">
          <span>01</span> / 04 <span className="index-line" />
        </div>
      </section>

      <section className="calendar-section" id="calendar">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Start where you are</p>
            <h2>Find a time that feels right.</h2>
          </div>
          <p>
            Join a movement class or choose one-on-one coaching. Each is a
            chance to explore a small change at a pace that fits you.
          </p>
        </div>
        <div className="calendar-filters" aria-label="Filter calendar">
          {!appointmentServiceId && (
            <label>
              <span>Service</span>
              <select
                aria-label="Filter by service"
                value={serviceFilter}
                onChange={(event) => setServiceFilter(event.target.value)}
              >
                <option value="all">All services</option>
                {filteredGroupServices.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span>Coach</span>
            <select
              aria-label="Filter by coach"
              value={coachFilter}
              onChange={(event) => {
                const nextCoachId = event.target.value;
                setCoachFilter(nextCoachId);
                setServiceFilter("all");
                if (
                  appointmentServiceId &&
                  nextCoachId !== "all" &&
                  appointmentService?.coach_id !== nextCoachId
                )
                  chooseAppointmentService("");
              }}
            >
              <option value="all">All coaches</option>
              {coaches.map(([coachId, name]) => (
                <option key={coachId} value={coachId}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {(serviceFilter !== "all" || coachFilter !== "all") && (
            <button
              className="clear-calendar-filters"
              type="button"
              onClick={() => {
                setServiceFilter("all");
                setCoachFilter("all");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <p className="payment-note">
          Reservations are saved to your account. Payment is arranged with the
          coach for this MVP.
        </p>
        {!isSupabaseConfigured && (
          <p className="demo-banner">
            Preview schedule · Connect Supabase to show your live services and
            sessions.
          </p>
        )}
        {notice && (
          <p className="notice-banner" role="status">
            {notice} <a href="#account">View my account →</a>
          </p>
        )}
        {error && (
          <p className="error-banner" role="alert">
            {error}{" "}
            {error.includes("Sign in") && (
              <a href="#account">Go to my account →</a>
            )}
          </p>
        )}
        {loading ? (
          <div className="loading-state">Gathering the next opportunities…</div>
        ) : (
          <>
            <div className="calendar-booking-layout">
              <div className="calendar-primary-column">
                <div className="month-calendar-grid">
                  {months.map((month) => (
                    <MonthCalendar
                      key={monthKey(month)}
                      month={month}
                      itemsByDate={currentItemsByDate}
                      itemLabel={
                        appointmentServiceId ? "appointment time" : "session"
                      }
                      selectedDate={selectedDate}
                      onSelect={setChosenDate}
                    />
                  ))}
                </div>
                <section className="selected-date-sessions" aria-live="polite">
                  <div className="selected-date-heading">
                    <p className="eyebrow">
                      {appointmentService
                        ? "One-on-one availability"
                        : "Upcoming group sessions"}
                    </p>
                    <h3>{selectedDateLabel || "No dates available yet"}</h3>
                  </div>
                  {appointmentService ? (
                    <>
                      <p className="appointment-availability-note">
                        Each time below fits the full{" "}
                        {appointmentService.duration_minutes}-minute service
                        between the coach’s work hours and scheduled sessions.
                      </p>
                      {appointmentLoading ? (
                        <p className="loading-state">
                          Checking{" "}
                          {appointmentService.coach_name || "the coach"}’s
                          availability…
                        </p>
                      ) : !selectedAppointmentSlots.length ? (
                        <div className="empty-state compact">
                          <h3>
                            {currentAvailableDates.length
                              ? "Choose a highlighted date."
                              : "No appointment times are available yet."}
                          </h3>
                          <p>
                            {currentAvailableDates.length
                              ? "Select a highlighted date to see bookable start times."
                              : "Try another service or check back later."}
                          </p>
                        </div>
                      ) : (
                        <div className="appointment-slot-grid">
                          {selectedAppointmentSlots.map((slot) => {
                            const bookingKey = `appointment:${appointmentService.id}:${slot.starts_at}`;
                            const isBooking = bookingSession === bookingKey;
                            return (
                              <button
                                className="appointment-slot"
                                type="button"
                                key={slot.starts_at}
                                disabled={isBooking || Boolean(bookingSession)}
                                onClick={() =>
                                  void presenter.bookAppointment(
                                    appointmentService.id,
                                    slot,
                                  )
                                }
                              >
                                <strong>
                                  {formatTime(slot.starts_at, slot.time_zone)}
                                </strong>
                                <span>
                                  Ends{" "}
                                  {formatTime(slot.ends_at, slot.time_zone)}
                                </span>
                                <small>
                                  {isBooking
                                    ? "Reserving…"
                                    : `${appointmentService.duration_minutes} minutes · ${formatCurrency(appointmentService.base_price_cents, appointmentService.currency)}`}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : !selectedSessions.length ? (
                    <div className="empty-state compact">
                      <h3>
                        {currentAvailableDates.length
                          ? "Choose a highlighted date."
                          : groupServices.length &&
                              (serviceFilter !== "all" || coachFilter !== "all")
                            ? "No sessions match these filters."
                            : appointmentServices.length
                              ? "No group sessions are scheduled yet."
                              : "Nothing on the calendar just yet."}
                      </h3>
                      <p>
                        {currentAvailableDates.length
                          ? "Select a highlighted date to see its sessions."
                          : groupServices.length &&
                              (serviceFilter !== "all" || coachFilter !== "all")
                            ? "Try changing or clearing your service and coach filters."
                            : appointmentServices.length
                              ? "You can choose a one-on-one service from the panel beside the calendar."
                              : "Check back soon for upcoming classes and one-on-one sessions."}
                      </p>
                    </div>
                  ) : (
                    <div className="calendar-session-list">
                      {selectedSessions.map(({ service, session }) => {
                        const reservedSeats = session.reserved_seats ?? 0;
                        const availableSeats = Math.max(
                          0,
                          session.capacity - reservedSeats,
                        );
                        const isFull = availableSeats === 0;
                        return (
                          <article
                            className="calendar-session-row"
                            key={session.id}
                          >
                            <div className="calendar-session-details">
                              <strong>{service.name}</strong>
                              <span>
                                {formatTime(session.starts_at)} –{" "}
                                {formatTime(session.ends_at)}
                              </span>
                              <span>
                                {reservedSeats} of {session.capacity} spots
                                booked ·{" "}
                                {isFull
                                  ? "Fully booked"
                                  : `${availableSeats} available`}
                              </span>
                              <p>
                                {session.location ||
                                  "Location shared after booking"}
                              </p>
                            </div>
                            <button
                              className="button button-outline"
                              type="button"
                              disabled={bookingSession === session.id || isFull}
                              onClick={() => void presenter.book(session.id)}
                            >
                              {bookingSession === session.id
                                ? "Saving…"
                                : isFull
                                  ? "Fully booked"
                                  : "Reserve a spot"}{" "}
                              {!isFull && <span aria-hidden="true">↗</span>}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
              <aside
                className="one-on-one-sidebar"
                aria-label="One-on-one services"
              >
                <p className="eyebrow">Meet one-on-one</p>
                <h3>Choose a service</h3>
                <p>
                  Pick a service to see start times that fit the coach’s
                  availability.
                </p>
                <button
                  className={`appointment-service-option${!appointmentServiceId ? " active" : ""}`}
                  type="button"
                  aria-pressed={!appointmentServiceId}
                  onClick={() => chooseAppointmentService("")}
                >
                  <strong>Group sessions</strong>
                  <span>Browse scheduled classes on the calendar</span>
                </button>
                {!filteredAppointmentServices.length ? (
                  <p className="appointment-service-empty">
                    {coachFilter === "all"
                      ? "No one-on-one services are currently published."
                      : "This coach has no published one-on-one services."}
                  </p>
                ) : (
                  filteredAppointmentServices.map((service) => (
                    <button
                      className={`appointment-service-option${appointmentServiceId === service.id ? " active" : ""}`}
                      type="button"
                      key={service.id}
                      aria-pressed={appointmentServiceId === service.id}
                      onClick={() => chooseAppointmentService(service.id)}
                    >
                      <strong>{service.name}</strong>
                      <span>
                        {service.coach_name || "Living Dawn coach"} ·{" "}
                        {service.duration_minutes} min
                      </span>
                      <span>
                        {formatCurrency(
                          service.base_price_cents,
                          service.currency,
                        )}
                      </span>
                    </button>
                  ))
                )}
              </aside>
            </div>
          </>
        )}
      </section>

      <section className="quote-band">
        <span className="quote-mark">“</span>
        <blockquote>
          A small change can open the door to the bigger changes you want.
        </blockquote>
        <p>One personal experiment at a time.</p>
      </section>
    </>
  );
}
