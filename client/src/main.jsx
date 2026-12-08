import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import App from './App.jsx';
import Home from './pages/Home.jsx';
import Dispatch from './pages/Dispatch.jsx';
import Rider from './pages/Rider.jsx';
import Track from './pages/Track.jsx';
import { ToastProvider } from './components/Toasts.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ToastProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Routes>
          <Route element={<App />}>
            <Route index element={<Home />} />
            <Route path="dispatch" element={<Dispatch />} />
            <Route path="rider" element={<Rider />} />
            <Route path="track" element={<Track />} />
            <Route path="track/:code" element={<Track />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  </React.StrictMode>,
);
