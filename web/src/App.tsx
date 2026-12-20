import { useEffect } from 'react';
import { BrowserRouter, HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './auth';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { RequestNotifier } from './components/RequestNotifier';
import { PublicationNotifier } from './components/PublicationNotifier';
import { Home } from './pages/Home';
import { PropertyDetail } from './pages/PropertyDetail';
import { AuthPage } from './pages/AuthPage';
import { OAuthCallback } from './pages/OAuthCallback';
import { Dashboard } from './pages/Dashboard';
import { NotFound } from './pages/NotFound';
import { Support } from './pages/Support';
import { Legal } from './pages/Legal';
import { Recovery } from './pages/Recovery';
import { Admin } from './pages/Admin';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function Layout() {
  return (
    <>
      <ScrollToTop />
      <Header />
      <RequestNotifier />
      <PublicationNotifier />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/propiedad/:id" element={<PropertyDetail />} />
          <Route path="/acceso" element={<AuthPage />} />
          <Route path="/auth/oauth/callback" element={<OAuthCallback />} />
          <Route path="/panel" element={<Dashboard />} />
          <Route path="/soporte" element={<Support />} />
          <Route path="/recuperar" element={<Recovery />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/aviso-legal" element={<Legal kind="aviso-legal" />} />
          <Route path="/privacidad" element={<Legal kind="privacidad" />} />
          <Route path="/condiciones" element={<Legal kind="condiciones" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}

export default function App() {
  const Router = import.meta.env.VITE_GITHUB === 'true' ? HashRouter : BrowserRouter;

  return (
    <Router>
      <AuthProvider>
        <Layout />
      </AuthProvider>
    </Router>
  );
}
