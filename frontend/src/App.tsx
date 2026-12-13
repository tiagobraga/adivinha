import React, { useEffect } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { MatomoTracker } from "./components/analytics/MatomoTracker";
import { ToastProvider } from "./components/resilience/ToastProvider";
import { BauhausShell } from "./components/ui/BauhausShell";
import { AuthProvider } from "./context/AuthContext";
import { AuthPage } from "./pages/AuthPage";
import { CreateEventPage } from "./pages/CreateEventPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EventEnterPage } from "./pages/EventEnterPage";
import { EventJoinPage } from "./pages/EventJoinPage";
import { EventPublicPage } from "./pages/EventPublicPage";
import { HomePage } from "./pages/HomePage";
import { AboutPage, PrivacyPage, TermsPage } from "./pages/LegalPages";
import { OrganizerEventPage } from "./pages/OrganizerEventPage";
import { ParticipantPortalPage } from "./pages/ParticipantPortalPage";
import { ProfilePage } from "./pages/ProfilePage";

function DeepLinkBridge() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handlePromise = CapApp.addListener("appUrlOpen", (event) => {
      try {
        const parsed = new URL(event.url);
        if (parsed.pathname) {
          navigate(parsed.pathname + parsed.search);
        }
      } catch {
        // ignore invalid deep link
      }
    });
    return () => {
      void handlePromise.then((h) => h.remove());
    };
  }, [navigate]);

  return null;
}

export function AppRoutes() {
  return (
    <>
      <DeepLinkBridge />
      <MatomoTracker />
      <BauhausShell>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/entrar" element={<AuthPage />} />
          <Route path="/painel" element={<DashboardPage />} />
          <Route path="/criar" element={<CreateEventPage />} />
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/organizar/:eventId" element={<OrganizerEventPage />} />
          <Route path="/e/:eventCode" element={<EventPublicPage />} />
          <Route path="/e/:eventCode/participar" element={<EventJoinPage />} />
          <Route path="/e/:eventCode/entrar" element={<EventEnterPage />} />
          <Route path="/e/:eventCode/p" element={<ParticipantPortalPage />} />
          <Route path="/sobre" element={<AboutPage />} />
          <Route path="/privacidade" element={<PrivacyPage />} />
          <Route path="/termos" element={<TermsPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </BauhausShell>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
