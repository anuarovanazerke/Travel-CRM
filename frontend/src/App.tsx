import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppShell } from "./layouts/AppShell";
import { useAuth } from "./services/AuthContext";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ClientsPage } from "./pages/ClientsPage";
import { ClientFormPage } from "./pages/ClientFormPage";
import { BookingsPage } from "./pages/BookingsPage";
import { BookingFormPage } from "./pages/BookingFormPage";
import { ToursPage } from "./pages/ToursPage";
import { AccountAccessPage } from "./pages/AccountAccessPage";
import { FollowupsPage } from "./pages/FollowupsPage";
import { TeamPage } from "./pages/TeamPage";
import { TourDetailPage } from "./pages/TourDetailPage";
import { TourEditPage } from "./pages/TourEditPage";

function ProtectedLayout() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-loading">Loading TravelCRM…</div>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-loading">Loading TravelCRM…</div>;
  return user ? <Navigate to="/dashboard" replace /> : <LoginPage />;
}

function TeamAccess() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-loading">Loading TravelCRM…</div>;
  const allowed = user?.role === "manager" || user?.role === "admin" || user?.is_staff;
  return allowed ? <TeamPage /> : <Navigate to="/dashboard" replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly />} />
      <Route path="/register" element={<AccountAccessPage mode="register" />} />
      <Route path="/forgot-password" element={<AccountAccessPage mode="forgot" />} />
      <Route path="/reset-password" element={<AccountAccessPage mode="reset" />} />
      <Route element={<ProtectedLayout />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="clients/new" element={<ClientFormPage />} />
          <Route path="clients/:id/edit" element={<ClientFormPage />} />
          <Route path="bookings" element={<BookingsPage />} />
          <Route path="tours" element={<ToursPage />} />
          <Route path="tours/new" element={<TourEditPage />} />
          <Route path="tours/:id/edit" element={<TourEditPage />} />
          <Route path="tours/:id" element={<TourDetailPage />} />
          <Route path="followups" element={<FollowupsPage />} />
          <Route path="team" element={<TeamAccess />} />
          <Route path="bookings/new" element={<BookingFormPage />} />
          <Route path="bookings/:id/edit" element={<BookingFormPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
