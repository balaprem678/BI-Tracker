import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getShiftAnalyticsToday, type SessionInfo } from "@/lib/tracker.functions";
import { reportEmployeeLocation } from "@/lib/alerts.functions";
import {
  calculateDistanceMeters,
  isWithinOfficeHoursIst,
  reverseGeocodeLocation,
} from "@/lib/location";

const GEOFENCE_RADIUS_METERS = 500;
const MAX_ACCEPTED_ACCURACY_METERS = 150;
const CLIENT_REPORT_THROTTLE_MS = 60_000; // Check/report at most once per minute while breached

/**
 * Runs in the background while an employee is clocked in.
 * Watches mobile/device GPS and notifies the server if the employee moves >500m
 * away from their check-in coordinates.
 */
export function EmployeeLocationWatcher({ session }: { session?: SessionInfo }) {
  const isEmployee = Boolean(session && session.role !== "admin");
  const shiftAnalyticsFn = useServerFn(getShiftAnalyticsToday);
  const reportLocationFn = useServerFn(reportEmployeeLocation);

  const { data: shiftAnalytics } = useQuery({
    queryKey: ["shift-analytics-today"],
    queryFn: () => shiftAnalyticsFn({}),
    enabled: isEmployee,
    refetchInterval: 30_000,
  });

  const activeShift = shiftAnalytics?.activeShift as any;
  const isClockedIn = Boolean(shiftAnalytics?.isClockedIn && activeShift);
  const checkInLat = activeShift?.clock_in_lat != null ? Number(activeShift.clock_in_lat) : null;
  const checkInLng = activeShift?.clock_in_lng != null ? Number(activeShift.clock_in_lng) : null;

  const lastReportedAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isEmployee || !isClockedIn || checkInLat == null || checkInLng == null) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;

    const handlePosition = async (pos: GeolocationPosition) => {
      if (!isWithinOfficeHoursIst()) return;
      const accuracy = Math.round(pos.coords.accuracy || 0);
      if (accuracy > MAX_ACCEPTED_ACCURACY_METERS) return;

      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const distance = calculateDistanceMeters(checkInLat, checkInLng, lat, lng);

      if (distance - accuracy <= GEOFENCE_RADIUS_METERS) return;

      const now = Date.now();
      if (inFlightRef.current || now - lastReportedAtRef.current < CLIENT_REPORT_THROTTLE_MS) {
        return;
      }

      inFlightRef.current = true;
      lastReportedAtRef.current = now;
      try {
        const locationName = await reverseGeocodeLocation(lat, lng);
        await reportLocationFn({
          data: {
            latitude: lat,
            longitude: lng,
            accuracy,
            locationName,
          },
        });
      } catch {
        // Silent retry on next position update
      } finally {
        inFlightRef.current = false;
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        void handlePosition(pos);
      },
      () => {
        // Ignore transient watch errors
      },
      {
        enableHighAccuracy: true,
        maximumAge: 30_000,
        timeout: 10_000,
      },
    );

    const checkOnce = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void handlePosition(pos);
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: 8_000 },
      );
    };

    // Re-check immediately when mobile user unlocks phone or returns to tab
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkOnce();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", checkOnce);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", checkOnce);
    };
  }, [isEmployee, isClockedIn, checkInLat, checkInLng, reportLocationFn]);

  return null;
}
