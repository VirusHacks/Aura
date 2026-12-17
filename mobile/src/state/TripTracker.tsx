/**
 * While a trip is active and the app is open, watches the position and reports
 * it at the trip cadence (30 s / 75 m), whichever tab is showing.
 * Background tracking with the app closed is a later step (see the design doc).
 */
import * as Location from "expo-location";
import { useEffect } from "react";
import { trips, useTrip } from "./app";
import { location, useLocation } from "./location";

export function TripTracker() {
  const active = useTrip((s) => s.trip?.phase === "active");
  const granted = useLocation((s) => s.permission === "granted");
  useEffect(() => {
    if (!active || !granted) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    void Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 25, timeInterval: 15_000 }, (pos) => {
      const geo = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      location.setState({ fix: geo });
      void trips.getState().onFix(geo, pos.coords.accuracy);
    }).then((s) => (cancelled ? s.remove() : (sub = s)));
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [active, granted]);
  return null;
}
