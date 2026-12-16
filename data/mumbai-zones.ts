/**
 * Mumbai air-quality zones: one WGS84 anchor per neighbourhood. Zone
 * boundaries are not drawn by hand: the geography pipeline
 * (scripts/mumbai/build-assets.ts) grows each zone over the land nearest to its
 * anchor (a land-only Voronoi), so a zone never spans open sea.
 *
 * Anchors are neighbourhood centres, cross-checked against the OpenStreetMap
 * place nodes (`place=suburb|neighbourhood`) by the pipeline, which reports any
 * anchor more than 1.5 km from the OSM node of the same name.
 *
 * No AQI values live here: every zone value comes from the live pipeline
 * (stations, else the CAMS model) or is shown as unavailable.
 */

export type MumbaiRegionId =
  | "south"
  | "south-central"
  | "central"
  | "western-coastal"
  | "western-suburbs"
  | "eastern-suburbs"
  | "eastern-industrial"
  | "green";

export interface MumbaiZoneDef {
  id: string;
  name: string;
  region: MumbaiRegionId;
  lat: number;
  lon: number;
  /** Land-use character, for the detail panel (not used for any value). */
  character: string;
}

export interface MumbaiRegionDef {
  id: MumbaiRegionId;
  name: string;
  short: string;
  description: string;
}

export const MUMBAI_REGIONS: readonly MumbaiRegionDef[] = [
  {
    id: "south",
    name: "South Mumbai",
    short: "South",
    description: "Colaba, Fort and Churchgate: the Gateway of India, CSMT, Marine Drive's Queen's Necklace and the port waterfront.",
  },
  {
    id: "south-central",
    name: "South Central Mumbai",
    short: "South Central",
    description: "Worli and Lower Parel towers, Haji Ali, Mahalaxmi Racecourse and the southern Sea Link and Coastal Road approaches.",
  },
  {
    id: "central",
    name: "Central Mumbai",
    short: "Central",
    description: "Dadar junction, Shivaji Park, Matunga, Sion, Dharavi and Wadala: dense mixed-use blocks where rail and road corridors cross.",
  },
  {
    id: "western-coastal",
    name: "Western Coastal Mumbai",
    short: "West Coast",
    description: "Bandra Fort and Bandstand, Carter Road, Khar, Santacruz, Vile Parle and Juhu Beach.",
  },
  {
    id: "western-suburbs",
    name: "Western Suburbs",
    short: "West Suburbs",
    description: "Andheri and the airport, then Jogeshwari to Dahisar along the Western Express Highway and the elevated metro lines.",
  },
  {
    id: "eastern-suburbs",
    name: "Eastern Suburbs",
    short: "East Suburbs",
    description: "Bandra Kurla Complex, Kurla, Ghatkopar, Vikhroli, Bhandup and Mulund along the Central line and Eastern Express Highway.",
  },
  {
    id: "eastern-industrial",
    name: "Eastern Industrial Corridor",
    short: "Industrial East",
    description: "Chembur, Govandi, Deonar, Mankhurd and Trombay: refineries, logistics yards and the Eastern Freeway beside Thane Creek.",
  },
  {
    id: "green",
    name: "Lakes & Green Ecosystems",
    short: "Lakes & Forest",
    description: "Powai Lake and IIT Bombay, Aarey's forest and Sanjay Gandhi National Park with the Vihar and Tulsi lakes.",
  },
];

export const MUMBAI_ZONES: readonly MumbaiZoneDef[] = [
  // South Mumbai
  { id: "mum-colaba", name: "Colaba", region: "south", lat: 18.9105, lon: 72.8195, character: "Seafront residential and tourist district on the southern peninsula." },
  { id: "mum-fort", name: "Fort", region: "south", lat: 18.9345, lon: 72.8355, character: "Heritage business district around CSMT, the Bombay High Court and Ballard Estate." },
  { id: "mum-churchgate", name: "Churchgate", region: "south", lat: 18.9322, lon: 72.8264, character: "Nariman Point offices, Oval Maidan and the Churchgate terminus." },
  { id: "mum-marine-lines", name: "Marine Lines", region: "south", lat: 18.9456, lon: 72.8236, character: "Marine Drive's art-deco frontage and the Queen's Necklace." },
  { id: "mum-girgaon", name: "Girgaon", region: "south", lat: 18.9535, lon: 72.8165, character: "Dense chawls and wadis behind Girgaon Chowpatty." },
  { id: "mum-malabar-hill", name: "Malabar Hill", region: "south", lat: 18.9547, lon: 72.8037, character: "Green hilltop residential area above Walkeshwar." },
  { id: "mum-mazgaon", name: "Mazgaon", region: "south", lat: 18.9653, lon: 72.8447, character: "Docks, shipyard and old residential quarters on the harbour side." },
  { id: "mum-byculla", name: "Byculla", region: "south", lat: 18.9767, lon: 72.8331, character: "Mixed residential and market area around the zoo and Byculla station." },
  // South Central
  { id: "mum-worli", name: "Worli", region: "south-central", lat: 19.0176, lon: 72.8172, character: "High-rise towers, the Sea Link landing and the Coastal Road." },
  { id: "mum-lower-parel", name: "Lower Parel", region: "south-central", lat: 18.9953, lon: 72.8303, character: "Former mill lands rebuilt as offices, malls and towers." },
  { id: "mum-mahalaxmi", name: "Mahalaxmi", region: "south-central", lat: 18.9826, lon: 72.8205, character: "Racecourse, Haji Ali and the Tardeo arterial roads." },
  { id: "mum-prabhadevi", name: "Prabhadevi", region: "south-central", lat: 19.0161, lon: 72.8296, character: "Residential towers and the Siddhivinayak temple." },
  // Central
  { id: "mum-dadar", name: "Dadar", region: "central", lat: 19.0188, lon: 72.8424, character: "Busy rail junction, markets and Shivaji Park." },
  { id: "mum-parel", name: "Parel", region: "central", lat: 19.0012, lon: 72.8386, character: "Hospitals, rail workshops and mixed residential blocks." },
  { id: "mum-matunga", name: "Matunga", region: "central", lat: 19.0273, lon: 72.8551, character: "Planned residential neighbourhood with heritage buildings." },
  { id: "mum-sion", name: "Sion", region: "central", lat: 19.0434, lon: 72.8622, character: "Road junction of the Eastern Express Highway and Sion–Panvel Highway." },
  { id: "mum-dharavi", name: "Dharavi", region: "central", lat: 19.0402, lon: 72.8535, character: "Dense residential and small-industry neighbourhood beside the Mahim Creek." },
  { id: "mum-wadala", name: "Wadala", region: "central", lat: 19.0170, lon: 72.8648, character: "Truck terminus, monorail depot and new residential towers." },
  { id: "mum-sewri", name: "Sewri", region: "central", lat: 19.0000, lon: 72.8566, character: "Harbour-side warehouses, the Sewri mudflats and the Atal Setu landing." },
  // Western coastal
  { id: "mum-bandra", name: "Bandra", region: "western-coastal", lat: 19.0596, lon: 72.8295, character: "Bandra Fort, Bandstand, Carter Road and Linking Road." },
  { id: "mum-mahim", name: "Mahim", region: "western-coastal", lat: 19.0388, lon: 72.8402, character: "Mahim Bay, Mahim Fort and the causeway to Bandra." },
  { id: "mum-khar", name: "Khar", region: "western-coastal", lat: 19.0712, lon: 72.8365, character: "Low-rise residential streets and the Khar Danda shore." },
  { id: "mum-santacruz", name: "Santacruz", region: "western-coastal", lat: 19.0810, lon: 72.8410, character: "Residential suburb between the Western line and the domestic terminal." },
  { id: "mum-juhu", name: "Juhu", region: "western-coastal", lat: 19.1048, lon: 72.8265, character: "Juhu Beach, bungalows and the aerodrome." },
  { id: "mum-vile-parle", name: "Vile Parle", region: "western-coastal", lat: 19.0990, lon: 72.8440, character: "Residential suburb beside the airport's western edge." },
  // Western suburbs
  { id: "mum-andheri-west", name: "Andheri West", region: "western-suburbs", lat: 19.1250, lon: 72.8320, character: "Lokhandwala, Oshiwara and the Metro Line 1 terminus." },
  { id: "mum-versova", name: "Versova", region: "western-suburbs", lat: 19.1335, lon: 72.8140, character: "Fishing village, beach and the Versova jetty." },
  { id: "mum-andheri-east", name: "Andheri East", region: "western-suburbs", lat: 19.1150, lon: 72.8610, character: "MIDC industrial estate, offices and the Western Express Highway." },
  { id: "mum-airport", name: "Airport (Sahar)", region: "western-suburbs", lat: 19.0957, lon: 72.8744, character: "Chhatrapati Shivaji Maharaj International Airport, Terminal 2 and Sahar." },
  { id: "mum-jogeshwari", name: "Jogeshwari", region: "western-suburbs", lat: 19.1376, lon: 72.8490, character: "Residential suburb between the Western line and the highway." },
  { id: "mum-goregaon", name: "Goregaon", region: "western-suburbs", lat: 19.1663, lon: 72.8494, character: "Film City edge, offices and Aarey's western boundary." },
  { id: "mum-malad", name: "Malad", region: "western-suburbs", lat: 19.1871, lon: 72.8486, character: "Malad creek, Mindspace offices and dense residential blocks." },
  { id: "mum-kandivali", name: "Kandivali", region: "western-suburbs", lat: 19.2047, lon: 72.8517, character: "Residential suburb with Thakur Village on the national park's edge." },
  { id: "mum-borivali", name: "Borivali", region: "western-suburbs", lat: 19.2307, lon: 72.8567, character: "Gateway to Sanjay Gandhi National Park." },
  { id: "mum-dahisar", name: "Dahisar", region: "western-suburbs", lat: 19.2502, lon: 72.8592, character: "Northern city limit on the Dahisar river and the highway check-naka." },
  // Eastern suburbs
  { id: "mum-bkc", name: "Bandra Kurla Complex", region: "eastern-suburbs", lat: 19.0667, lon: 72.8679, character: "Business district on reclaimed land beside the Mithi River." },
  { id: "mum-kurla", name: "Kurla", region: "eastern-suburbs", lat: 19.0726, lon: 72.8845, character: "Rail junction, LBS Marg and dense residential areas." },
  { id: "mum-ghatkopar", name: "Ghatkopar", region: "eastern-suburbs", lat: 19.0860, lon: 72.9081, character: "Metro Line 1 terminus and the Eastern Express Highway." },
  { id: "mum-vikhroli", name: "Vikhroli", region: "eastern-suburbs", lat: 19.1111, lon: 72.9280, character: "Godrej industrial estate and the Thane Creek mangroves." },
  { id: "mum-kanjurmarg", name: "Kanjurmarg", region: "eastern-suburbs", lat: 19.1290, lon: 72.9330, character: "Landfill, mangroves and new residential towers." },
  { id: "mum-bhandup", name: "Bhandup", region: "eastern-suburbs", lat: 19.1440, lon: 72.9370, character: "Water-treatment complex and residential suburb below the hills." },
  { id: "mum-mulund", name: "Mulund", region: "eastern-suburbs", lat: 19.1720, lon: 72.9560, character: "Northern suburb on the Thane border." },
  // Eastern industrial corridor
  { id: "mum-chembur", name: "Chembur", region: "eastern-industrial", lat: 19.0522, lon: 72.9005, character: "Residential suburb beside the refinery belt and monorail." },
  { id: "mum-govandi", name: "Govandi", region: "eastern-industrial", lat: 19.0553, lon: 72.9154, character: "Dense residential area near the Deonar landfill." },
  { id: "mum-deonar", name: "Deonar", region: "eastern-industrial", lat: 19.0688, lon: 72.9220, character: "Deonar dumping ground and abattoir beside the creek." },
  { id: "mum-mankhurd", name: "Mankhurd", region: "eastern-industrial", lat: 19.0480, lon: 72.9320, character: "Harbour-line terminus area and the Vashi bridge approach." },
  { id: "mum-trombay", name: "Trombay", region: "eastern-industrial", lat: 19.0090, lon: 72.9230, character: "Trombay hill, BARC and the port-side industrial estate." },
  { id: "mum-mahul", name: "Mahul", region: "eastern-industrial", lat: 19.0160, lon: 72.8930, character: "Refineries, fertiliser and chemical plants on the harbour shore." },
  // Lakes & green
  { id: "mum-powai", name: "Powai", region: "green", lat: 19.1176, lon: 72.9060, character: "Powai Lake, IIT Bombay and Hiranandani Gardens." },
  { id: "mum-aarey", name: "Aarey", region: "green", lat: 19.1580, lon: 72.8760, character: "Aarey Milk Colony's forest, dairy units and tribal hamlets." },
  { id: "mum-sgnp", name: "Sanjay Gandhi National Park", region: "green", lat: 19.2140, lon: 72.9100, character: "Protected forest with the Kanheri caves and the Vihar and Tulsi lakes." },
];

export const MUMBAI_ZONE_BY_ID: Readonly<Record<string, MumbaiZoneDef>> = Object.fromEntries(MUMBAI_ZONES.map((z) => [z.id, z]));
