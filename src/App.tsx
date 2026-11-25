import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminEventsPage } from './pages/AdminEventsPage';
import { AdminEventWorkspacePage } from './pages/AdminEventWorkspacePage';
import { DeskPage } from './pages/DeskPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { TicketPage } from './pages/TicketPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/ticket" element={<TicketPage />} />
        <Route path="/desk" element={<DeskPage />} />
        <Route
          path="/admin/events"
          element={
            <ProtectedRoute>
              <AdminEventsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/events/:eventId"
          element={
            <ProtectedRoute>
              <AdminEventWorkspacePage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
