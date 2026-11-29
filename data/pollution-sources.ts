import type { PollutionSource, SourceCategory } from "../types/air-quality";

/**
 * Real, named emission hotspots in Delhi. Locations are the places' actual
 * coordinates; `position` is where the place sits on the stylised 3D city
 * (its modelled landmark where one exists, otherwise the projected location,
 * kept inside the map). Intensities are NOT stored here: they come live from
 * the nearest CPCB station's matching pollutant (lib/live-data/source-signals.ts).
 *
 * Only categories with a measurable live signal are listed: traffic (NO₂/CO),
 * industry (SO₂, PM10) and waste burning (PM2.5 + satellite fire detections).
 */
const src = (
  id: string,
  name: string,
  category: SourceCategory,
  zoneId: string,
  position: [number, number],
  lat: number,
  lon: number,
  note: string,
): PollutionSource => ({ id, name, category, zoneId, position, geo: { lat, lon }, note });

export const POLLUTION_SOURCES: PollutionSource[] = [
  // Traffic hubs — signal: NO₂ / CO at the nearest station.
  src("src-ito", "ITO junction", "traffic", "z-ig", [34, 8], 28.6289, 77.241, "One of Delhi's busiest signalised junctions; CPCB's ITO monitoring station stands beside it."),
  src("src-kg-isbt", "Kashmere Gate ISBT", "traffic", "z-kg", [-35, -81], 28.6676, 77.228, "Delhi's main interstate bus terminal and metro interchange."),
  src("src-an-isbt", "Anand Vihar ISBT & railway terminal", "traffic", "z-an", [106, 15], 28.646, 77.316, "Interstate buses, rail terminal and the Delhi–UP border traffic; DPCC's Anand Vihar station is among the city's most polluted."),
  src("src-ndls", "New Delhi Railway Station", "traffic", "z-ndls", [-12, -38.5], 28.643, 77.219, "Forecourt taxi, auto and bus stands at Delhi's busiest station."),
  src("src-rf-ring", "Ring Road at Red Fort", "traffic", "z-rf", [56, -66], 28.6562, 77.244, "Ring Road through-traffic between the fort and the Yamuna."),
  src("src-np-ring", "Outer Ring Road at Nehru Place", "traffic", "z-np", [56, 50], 28.5491, 77.2513, "Outer Ring Road flyover approach beside the Nehru Place business district."),
  src("src-nh48", "NH-48 corridor (Mahipalpur)", "traffic", "z-nh", [-98, 74], 28.543, 77.125, "Delhi–Gurugram expressway with heavy freight and airport traffic."),
  src("src-dhaula-kuan", "Dhaula Kuan interchange", "traffic", "z-hk", [-57.8, 14], 28.5918, 77.1617, "Ring Road / NH-48 interchange carrying airport and Gurugram traffic."),
  // Industry — signal: SO₂ (fuel burning) or PM10 at the nearest station.
  src("src-mayapuri", "Mayapuri Industrial Area", "industrial", "z-mp", [-95, -26], 28.639, 77.128, "Metal scrap and recycling cluster with small furnaces."),
  src("src-wazirpur", "Wazirpur Industrial Area", "industrial", "z-ow", [-75.4, -77], 28.697, 77.165, "Steel pickling and re-rolling units in north-west Delhi."),
  src("src-okhla-ind", "Okhla Industrial Area", "industrial", "z-np", [81.7, 87.4], 28.53, 77.272, "Large mixed industrial estate in south-east Delhi."),
  // Waste — signal: PM2.5 at the nearest station + satellite fire detections within 3 km.
  src("src-ghazipur", "Ghazipur landfill", "waste-burning", "z-mv", [127, 89], 28.6253, 77.3272, "Delhi's largest landfill; surface fires recur, especially in dry months."),
  src("src-bhalswa", "Bhalswa landfill", "waste-burning", "z-ow", [-93, -100], 28.7425, 77.157, "North Delhi landfill with recurring fires (beyond the modelled map; shown at its edge)."),
  src("src-okhla-landfill", "Okhla landfill", "waste-burning", "z-np", [100, 100], 28.5103, 77.2837, "South Delhi landfill beside the Okhla waste-to-energy plant (shown at the map edge)."),
];
