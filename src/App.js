import React, { useEffect, useMemo, useRef, useState } from "react";

// Haversine distance between GPS points
function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function metersFmt(m) {
  if (!isFinite(m)) return "0 m";
  if (m < 1000) return `${m.toFixed(0)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

function paceFromMsPerKm(msPerKm) {
  if (!isFinite(msPerKm) || msPerKm <= 0) return "–";
  const totalSec = msPerKm / 1000;
  const min = Math.floor(totalSec / 60);
  const sec = Math.round(totalSec % 60).toString().padStart(2, "0");
  return `${min}:${sec} /km`;
}

export default function App() {
  const [watching, setWatching] = useState(false);
  const [position, setPosition] = useState(null);
  const [path, setPath] = useState([]);
  const [points, setPoints] = useState([]);
  const [segments, setSegments] = useState([]);
  const [totalMeters, setTotalMeters] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [announceEvery, setAnnounceEvery] = useState(100); // default 100 meters
  const [nextAnnounceAt, setNextAnnounceAt] = useState(100);
  const [status, setStatus] = useState("");

  const synthRef = useRef(null);
  const watchIdRef = useRef(null);

  useEffect(() => {
    synthRef.current = window.speechSynthesis || null;
  }, []);

  const speak = (text) => {
    if (!voiceEnabled || !synthRef.current) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02;
    synthRef.current.cancel();
    synthRef.current.speak(u);
  };

  const startWatch = () => {
    if (!("geolocation" in navigator)) {
      setStatus("Geolocation not supported.");
      return;
    }
    setStartTime(Date.now());
    setPath([]);
    setPoints([]);
    setSegments([]);
    setTotalMeters(0);
    setNextAnnounceAt(announceEvery);
    setStatus("Starting GPS...");
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const t = pos.timestamp;
        const p = { lat: latitude, lon: longitude, acc: accuracy, speed, t };
        setPosition(p);
        setPath((prev) => {
          if (prev.length === 0) return [p];
          const last = prev[prev.length - 1];
          const d = haversineMeters(last, p);
          if (p.acc && p.acc > 50 && d > 50) return prev;
          const next = [...prev, p];
          setTotalMeters((m) => m + d);
          return next;
        });
        setStatus("");
      },
      (err) => setStatus(err.message || "Location error"),
      { enableHighAccuracy: true, maximumAge: 500, timeout: 15000 }
    );
    watchIdRef.current = id;
    setWatching(true);
  };

  const stopWatch = () => {
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setWatching(false);
    setStatus("Stopped.");
  };

  // Auto-mark waypoint every custom meters
  useEffect(() => {
    if (!watching || !position) return;
    if (totalMeters >= nextAnnounceAt) {
      const label = String.fromCharCode(65 + points.length); // A, B, C...
      const pt = { label, lat: position.lat, lon: position.lon, t: Date.now() };
      setPoints((prev) => [...prev, pt]);
      if (points.length > 0) {
        const prevPt = points[points.length - 1];
        const d = haversineMeters(prevPt, pt);
        setSegments((s) => [...s, { from: prevPt.label, to: pt.label, meters: d }]);
      }
      speak(`${Math.round(nextAnnounceAt)} meters`);
      setNextAnnounceAt((n) => n + announceEvery);
    }
  }, [totalMeters, nextAnnounceAt, announceEvery, watching, position, points]);

  const totalSegMeters = useMemo(
    () => segments.reduce((sum, s) => sum + s.meters, 0),
    [segments]
  );

  const elapsedMs = startTime ? Date.now() - startTime : 0;
  const msPerKm = totalMeters > 0 ? elapsedMs / (totalMeters / 1000) : NaN;

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900 p-6">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold mb-2">Road-to-Track (Auto)</h1>
        <p className="text-sm mb-4">
          Automatically marks waypoints every custom distance and announces them.
        </p>

        <div className="mb-4 flex gap-2 flex-wrap">
          {!watching ? (
            <button onClick={startWatch} className="px-4 py-2 rounded-2xl bg-green-600 text-white shadow">
              Start
            </button>
          ) : (
            <button onClick={stopWatch} className="px-4 py-2 rounded-2xl bg-yellow-500 text-white shadow">
              Pause
            </button>
          )}

          <label className="flex items-center gap-2 text-sm">
            Announce every
            <input
              type="number"
              min={25}
              step={25}
              value={announceEvery}
              onChange={(e) => setAnnounceEvery(Math.max(25, Number(e.target.value) || 100))}
              className="w-20 border rounded px-2 py-1"
            />
            meters
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={voiceEnabled}
              onChange={(e) => setVoiceEnabled(e.target.checked)}
            />
            Voice cues
          </label>
        </div>

        <div className="grid md:grid-cols-3 gap-3 mb-4">
          <div className="bg-white rounded-2xl shadow p-4">
            <div className="text-xs uppercase tracking-wide mb-1">Status</div>
            <div className="text-sm">{status || (watching ? "Tracking…" : "Idle")}</div>
          </div>
          <div className="bg-white rounded-2xl shadow p-4">
            <div className="text-xs uppercase tracking-wide mb-1">Current fix</div>
            <div className="text-sm">
              {position ? (
                <>
                  <div>Lat {position.lat.toFixed(6)}, Lon {position.lon.toFixed(6)}</div>
                  <div>Accuracy: {position.acc ? `${Math.round(position.acc)} m` : "n/a"}</div>
                  <div>Speed: {position.speed ? `${(position.speed * 3.6).toFixed(1)} km/h` : "n/a"}</div>
                </>
              ) : (
                <div>—</div>
              )}
            </div>
          </div>
          <div className="bg-white rounded-2xl shadow p-4">
            <div className="text-xs uppercase tracking-wide mb-1">Totals</div>
            <div className="text-sm">
              <div>Breadcrumb distance: {metersFmt(totalMeters)}</div>
              <div>Waypoint segments: {metersFmt(totalSegMeters)}</div>
              <div>Pace: {paceFromMsPerKm(msPerKm)}</div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow p-4">
          <div className="text-sm font-semibold mb-2">Waypoints</div>
          {points.length === 0 ? (
            <div className="text-sm text-gray-600">
              Waypoints will appear automatically as you travel the set distance.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Label</th>
                  <th className="py-2 pr-2">Latitude</th>
                  <th className="py-2 pr-2">Longitude</th>
                  <th className="py-2 pr-2">Meters</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, idx) => {
                  const seg = idx > 0 ? segments[idx - 1] : null;
                  return (
                    <tr key={idx} className="border-b last:border-0">
                      <td className="py-2 pr-2">{idx + 1}</td>
                      <td className="py-2 pr-2 font-medium">{p.label}</td>
                      <td className="py-2 pr-2">{p.lat.toFixed(6)}</td>
                      <td className="py-2 pr-2">{p.lon.toFixed(6)}</td>
                      <td className="py-2 pr-2">{seg ? `${Math.round(seg.meters)} m` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="text-xs text-gray-500 mt-4">
          Tip: For best accuracy, start in open sky and wait for GPS accuracy to be low.
        </div>
      </div>
    </div>
  );
}


