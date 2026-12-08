// Lagos geography used by the app.
//
// AREAS are the places a customer can pick as origin or destination.
// JUNCTIONS are extra points on the road network (bridges, interchanges)
// that routes pass through but nobody ships "to".
// EDGES connect nodes and say which traffic CORRIDOR each road belongs to.
//
// Coordinates are approximate and good enough for a learning project.
// This is a hand-made simplification of the real road network, not a
// substitute for a routing engine (see README "Going further").

export const AREAS = [
  { id: 'victoria_island', name: 'Victoria Island', lat: 6.4281, lng: 3.4219, side: 'island', description: 'Business district: banks, embassies, offices' },
  { id: 'ikoyi', name: 'Ikoyi', lat: 6.4500, lng: 3.4350, side: 'island', description: 'Residential and corporate, Falomo axis' },
  { id: 'lekki', name: 'Lekki Phase 1', lat: 6.4474, lng: 3.4706, side: 'island', description: 'Admiralty Way, Lekki-Epe Expressway' },
  { id: 'ajah', name: 'Ajah', lat: 6.4682, lng: 3.5701, side: 'island', description: 'Far end of the Lekki-Epe corridor' },
  { id: 'lagos_island', name: 'Lagos Island (Marina)', lat: 6.4530, lng: 3.3920, side: 'island', description: 'Marina, Broad Street, Balogun Market' },
  { id: 'yaba', name: 'Yaba', lat: 6.5095, lng: 3.3790, side: 'mainland', description: 'Tech hub, UNILAG, Sabo' },
  { id: 'surulere', name: 'Surulere', lat: 6.4969, lng: 3.3536, side: 'mainland', description: 'Adeniran Ogunsanya, National Stadium' },
  { id: 'ikeja', name: 'Ikeja', lat: 6.6018, lng: 3.3515, side: 'mainland', description: 'State capital, Computer Village, Allen Avenue' },
  { id: 'maryland', name: 'Maryland', lat: 6.5710, lng: 3.3670, side: 'mainland', description: 'Ikorodu Road interchange' },
  { id: 'gbagada', name: 'Gbagada', lat: 6.5530, lng: 3.3910, side: 'mainland', description: 'Gateway to the Third Mainland Bridge' },
  { id: 'oshodi', name: 'Oshodi', lat: 6.5560, lng: 3.3440, side: 'mainland', description: 'Transport interchange, Oshodi-Apapa Expressway' },
  { id: 'apapa', name: 'Apapa', lat: 6.4474, lng: 3.3616, side: 'mainland', description: 'Port area, heavy truck traffic' },
  { id: 'festac', name: 'Festac Town', lat: 6.4660, lng: 3.2840, side: 'mainland', description: 'Off the Lagos-Badagry Expressway' },
  { id: 'ikorodu', name: 'Ikorodu', lat: 6.6150, lng: 3.5070, side: 'mainland', description: 'End of Ikorodu Road' },
];

export const JUNCTIONS = [
  { id: 'oworonshoki', name: 'Oworonshoki (Third Mainland Bridge north)', lat: 6.5490, lng: 3.4040 },
  { id: 'tmb_mid', name: 'Third Mainland Bridge', lat: 6.5050, lng: 3.4060 },
  { id: 'adekunle', name: 'Adekunle ramp (Ebute Metta)', lat: 6.4960, lng: 3.3920 },
  { id: 'adeniji', name: 'Adeniji Adele (Third Mainland Bridge south)', lat: 6.4610, lng: 3.3990 },
  { id: 'obalende', name: 'Obalende', lat: 6.4490, lng: 3.4060 },
  { id: 'lekki_toll', name: 'Lekki Toll Gate', lat: 6.4363, lng: 3.4440 },
  { id: 'link_bridge', name: 'Lekki-Ikoyi Link Bridge', lat: 6.4520, lng: 3.4520 },
  { id: 'chevron', name: 'Chevron / Lekki Conservation', lat: 6.4440, lng: 3.5240 },
  { id: 'iddo', name: 'Iddo (Carter Bridge north)', lat: 6.4690, lng: 3.3860 },
  { id: 'ijora', name: 'Ijora (Eko Bridge west)', lat: 6.4660, lng: 3.3700 },
  { id: 'costain', name: 'Costain', lat: 6.4840, lng: 3.3690 },
  { id: 'ojuelegba', name: 'Ojuelegba', lat: 6.5080, lng: 3.3640 },
  { id: 'onipanu', name: 'Onipanu', lat: 6.5390, lng: 3.3680 },
  { id: 'anthony', name: 'Anthony', lat: 6.5640, lng: 3.3770 },
  { id: 'ojota', name: 'Ojota', lat: 6.5840, lng: 3.3820 },
  { id: 'ketu', name: 'Ketu', lat: 6.5970, lng: 3.3920 },
  { id: 'mile12', name: 'Mile 12', lat: 6.6080, lng: 3.4050 },
  { id: 'mile2', name: 'Mile 2', lat: 6.4610, lng: 3.3160 },
  { id: 'cele', name: 'Cele (Oshodi-Apapa Expressway)', lat: 6.5170, lng: 3.3330 },
];

// Traffic corridors. Each has a free-flow speed and a congestion profile.
// "inbound" means travelling TOWARDS the Island business districts (Lagos
// Island / Victoria Island), "outbound" means away from them. Numbers are
// the extra delay added at the morning peak (am), midday (midday) and the
// evening peak (pm). A total multiplier of 3 means the trip takes 3x as long
// as it would at 3 a.m. See src/eta/traffic.js for how they are combined.
export const CORRIDORS = {
  third_mainland: {
    name: 'Third Mainland Bridge',
    freeFlowKmh: 70,
    base: 1.0,
    inbound: { am: 3.2, midday: 0.4, pm: 0.8 },
    outbound: { am: 0.6, midday: 0.4, pm: 3.0 },
  },
  lekki_epe: {
    name: 'Lekki-Epe Expressway',
    freeFlowKmh: 55,
    base: 1.1,
    inbound: { am: 2.8, midday: 0.6, pm: 1.0 },
    outbound: { am: 0.8, midday: 0.6, pm: 3.4 },
  },
  lekki_ikoyi_link: {
    name: 'Lekki-Ikoyi Link Bridge',
    freeFlowKmh: 50,
    base: 1.0,
    inbound: { am: 1.8, midday: 0.3, pm: 0.8 },
    outbound: { am: 0.6, midday: 0.3, pm: 2.4 },
  },
  ikorodu_road: {
    name: 'Ikorodu Road',
    freeFlowKmh: 50,
    base: 1.1,
    inbound: { am: 2.6, midday: 0.7, pm: 1.0 },
    outbound: { am: 0.8, midday: 0.7, pm: 2.6 },
  },
  carter_eko: {
    name: 'Carter & Eko Bridges',
    freeFlowKmh: 55,
    base: 1.0,
    inbound: { am: 2.2, midday: 0.5, pm: 0.8 },
    outbound: { am: 0.7, midday: 0.5, pm: 2.2 },
  },
  apapa_port: {
    name: 'Apapa port roads',
    freeFlowKmh: 35,
    base: 1.8, // trucks queueing for the ports make this slow all day
    inbound: { am: 1.0, midday: 1.0, pm: 1.2 },
    outbound: { am: 1.0, midday: 1.0, pm: 1.2 },
  },
  apapa_oshodi: {
    name: 'Oshodi-Apapa Expressway',
    freeFlowKmh: 50,
    base: 1.4,
    inbound: { am: 1.5, midday: 0.6, pm: 1.4 },
    outbound: { am: 1.2, midday: 0.6, pm: 1.8 },
  },
  mainland_arterial: {
    name: 'Mainland arterial roads',
    freeFlowKmh: 45,
    base: 1.1,
    inbound: { am: 1.8, midday: 0.5, pm: 0.9 },
    outbound: { am: 0.9, midday: 0.5, pm: 1.8 },
  },
  island_local: {
    name: 'Island streets (VI, Ikoyi, Obalende)',
    freeFlowKmh: 30,
    base: 1.1,
    inbound: { am: 1.0, midday: 0.8, pm: 1.6 },
    outbound: { am: 1.0, midday: 0.8, pm: 1.6 },
  },
  mainland_local: {
    name: 'Mainland streets',
    freeFlowKmh: 30,
    base: 1.1,
    inbound: { am: 1.0, midday: 0.6, pm: 1.2 },
    outbound: { am: 1.0, midday: 0.6, pm: 1.2 },
  },
};

// Roads are two-way. [from, to, corridor, roadFactor?]
// roadFactor turns straight-line distance into a rough road distance
// (roads wind; bridges are fairly straight).
export const EDGES = [
  // Third Mainland Bridge corridor
  ['gbagada', 'oworonshoki', 'mainland_arterial'],
  ['oworonshoki', 'tmb_mid', 'third_mainland', 1.05],
  ['tmb_mid', 'adeniji', 'third_mainland', 1.05],
  ['tmb_mid', 'adekunle', 'third_mainland', 1.1],
  ['adekunle', 'yaba', 'mainland_local'],
  // Lagos Island, Ikoyi, VI
  ['adeniji', 'lagos_island', 'island_local'],
  ['adeniji', 'obalende', 'island_local'],
  ['lagos_island', 'obalende', 'island_local'],
  ['obalende', 'ikoyi', 'island_local'],
  ['obalende', 'victoria_island', 'island_local'],
  ['ikoyi', 'victoria_island', 'island_local'], // Falomo Bridge
  // Lekki side
  ['victoria_island', 'lekki_toll', 'lekki_epe'],
  ['lekki_toll', 'lekki', 'lekki_epe'],
  ['lekki', 'chevron', 'lekki_epe'],
  ['chevron', 'ajah', 'lekki_epe'],
  ['ikoyi', 'link_bridge', 'lekki_ikoyi_link', 1.05],
  ['link_bridge', 'lekki', 'lekki_ikoyi_link', 1.05],
  // Carter and Eko bridges
  ['lagos_island', 'iddo', 'carter_eko', 1.05],
  ['lagos_island', 'ijora', 'carter_eko', 1.1],
  ['iddo', 'costain', 'mainland_local'],
  ['iddo', 'adekunle', 'mainland_local'],
  ['ijora', 'costain', 'mainland_local'],
  ['ijora', 'apapa', 'apapa_port'],
  // Mainland
  ['costain', 'surulere', 'mainland_local'],
  ['costain', 'yaba', 'mainland_local'],
  ['surulere', 'ojuelegba', 'mainland_local'],
  ['ojuelegba', 'yaba', 'mainland_local'],
  ['ojuelegba', 'onipanu', 'mainland_local'],
  ['surulere', 'cele', 'mainland_local'],
  // Ikorodu Road
  ['yaba', 'onipanu', 'ikorodu_road'],
  ['onipanu', 'anthony', 'ikorodu_road'],
  ['anthony', 'maryland', 'ikorodu_road'],
  ['maryland', 'ojota', 'ikorodu_road'],
  ['ojota', 'ketu', 'ikorodu_road'],
  ['ketu', 'mile12', 'ikorodu_road'],
  ['mile12', 'ikorodu', 'ikorodu_road', 1.15],
  ['gbagada', 'anthony', 'mainland_arterial'],
  ['gbagada', 'ketu', 'mainland_arterial'],
  // Ikeja and Oshodi
  ['maryland', 'ikeja', 'mainland_arterial'],
  ['oshodi', 'ikeja', 'mainland_arterial'],
  ['oshodi', 'anthony', 'mainland_local'],
  // Oshodi-Apapa Expressway and the south-west
  ['oshodi', 'cele', 'apapa_oshodi'],
  ['cele', 'mile2', 'apapa_oshodi'],
  ['mile2', 'apapa', 'apapa_port'],
  ['mile2', 'festac', 'mainland_arterial'],
];

// The point "inbound" traffic heads towards: between Marina and VI.
export const CBD = { lat: 6.4420, lng: 3.4100 };

export const SEED_RIDERS = [
  { name: 'Tunde Bakare', phone: '+2348031234501', vehicle: 'bike', plate: 'LND-482-QA' },
  { name: 'Chiamaka Obi', phone: '+2348031234502', vehicle: 'bike', plate: 'KJA-119-XB' },
  { name: 'Ibrahim Musa', phone: '+2348031234503', vehicle: 'van', plate: 'EKY-730-GH' },
  { name: 'Funke Adeyemi', phone: '+2348031234504', vehicle: 'bike', plate: 'APP-264-LS' },
];
