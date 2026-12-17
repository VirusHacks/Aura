import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { CITIES } from "@aura/lib/cities/registry";
import { nearMe } from "@/lib/nearMe";
import { trips, useAir, useTrip } from "@/state/app";
import { location, useLocation } from "@/state/location";
import { prepareNotifications } from "@/state/notify";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/useTheme";
import { Card } from "@/ui/Card";
import { AlertCard } from "@/ui/commute/AlertCard";
import { DestinationPicker } from "@/ui/commute/DestinationPicker";
import { RoutesCard } from "@/ui/commute/RoutesCard";
import { SignedOutCard } from "@/ui/commute/SignedOutCard";
import { TripCard } from "@/ui/commute/TripCard";
import { Screen } from "@/ui/Screen";
import { Txt } from "@/ui/Txt";

export default function CommuteTab() {
  const { t } = useTheme();
  const status = useSession((s) => s.status);
  const signedIn = status === "signed-in";
  const city = useAir((s) => s.city);
  const view = useAir((s) => s.view);
  const fix = useLocation((s) => s.fix);
  const permission = useLocation((s) => s.permission);
  const trip = useTrip((s) => s.trip);
  const evaluation = useTrip((s) => s.evaluation);
  const comparison = useTrip((s) => s.comparison);
  const busy = useTrip((s) => s.busy);
  const error = useTrip((s) => s.error);

  useEffect(() => {
    if (signedIn) void trips.getState().restore();
  }, [signedIn]);

  const zones = view?.zones ?? [];
  const near = useMemo(() => nearMe(fix, city), [fix, city]);
  const fromZone = near.reason === "here" ? zones.find((z) => z.id === near.zoneId) ?? null : null;
  const here = trip?.currentZoneId ? zones.find((z) => z.id === trip.currentZoneId) ?? null : null;
  const destination = trip?.destinationZoneId ? zones.find((z) => z.id === trip.destinationZoneId) ?? null : null;
  const latestAlert = trip?.alerts.filter((a) => a.status === "active").at(-1) ?? null;
  const tripElsewhere = trip?.city && trip.city !== city;

  const locationNote =
    permission !== "granted"
      ? "Location is needed to start a trip from where you are."
      : near.reason === "outside"
        ? `You're outside ${CITIES[city].name}'s coverage. Switch city at the top, or start when you're in the city.`
        : null;

  if (!signedIn) {
    return <Screen>{status === "unknown" ? null : <SignedOutCard />}</Screen>;
  }

  return (
    <Screen onRefresh={() => void trips.getState().restore()} refreshing={false}>
      {error && (
        <Card style={{ borderColor: t.amber }}>
          <Txt variant="small" tone="ink2">
            {error}
          </Txt>
        </Card>
      )}
      {tripElsewhere && (
        <Card>
          <Txt variant="small" tone="ink2">
            This trip is in {CITIES[trip!.city!].name}. Switch city at the top to see its zones.
          </Txt>
        </Card>
      )}
      {trip ? (
        <>
          {latestAlert && !comparison && <AlertCard alert={latestAlert} busy={busy} onRoutes={() => void trips.getState().compareRoutes()} />}
          {comparison && (
            <RoutesCard
              comparison={comparison}
              busy={busy}
              onClose={() => trips.getState().dismissComparison()}
              onTake={() => {
                const alt = comparison.alternatives.find((a) => a.routeId === comparison.alternative?.id);
                if (alt) void trips.getState().takeRoute(alt);
              }}
            />
          )}
          <TripCard
            trip={trip}
            here={here}
            destination={destination}
            busy={busy}
            noReading={evaluation !== null && evaluation.reading === null}
            onPause={() => void trips.getState().pause()}
            onResume={() => void trips.getState().resume()}
            onEnd={() => void trips.getState().end()}
            onRoutes={() => void trips.getState().compareRoutes()}
          />
        </>
      ) : (
        <DestinationPicker
          zones={zones}
          fromName={fromZone?.name ?? null}
          canStart={permission === "granted" && near.reason === "here"}
          busy={busy}
          locationNote={locationNote}
          onStart={async (zoneId) => {
            void prepareNotifications();
            const p = (await location.getState().locate()) ?? fix;
            await trips.getState().start({ city, destinationZoneId: zoneId, fix: p });
          }}
        />
      )}
      <View style={{ paddingHorizontal: 12 }}>
        <Txt variant="small" style={{ textAlign: "center", fontSize: 11.5 }}>
          Aura tracks your trip while the app is open. Alerts use the same rules as the watch: once per zone, look-ahead on your route, never on stale data.
        </Txt>
      </View>
    </Screen>
  );
}
