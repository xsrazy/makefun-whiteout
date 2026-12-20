// missions.js — the four sorties of the last supply run, in order. Fuel and
// damage carry between them; the service screen between missions is where
// the three maintenance credits get spent.

export const MISSIONS = [
  {
    id: 1,
    title: 'Medicine Run',
    from: 'base', to: 'village',
    palette: 'dawn',
    cargoKg: 90, cargoLabel: 'MEDICINE · 90 KG', cargoVisible: true, passengers: false,
    wind: { x: 1.2, z: 0.4 }, snow: 0.06, gust: 0.4,
    briefing: 'First light, clear and cold. Alder Village clinic is out of '
      + 'insulin and the road is snowed shut. Load the medicine crates, fly '
      + 'north up the valley, and put her down on the village gravel strip. '
      + 'An easy leg — learn the aeroplane.',
    objective: 'Deliver medicine to Alder Village',
  },
  {
    id: 2,
    title: 'Heavy Lift',
    from: 'village', to: 'summit',
    palette: 'noon',
    cargoKg: 420, cargoLabel: 'GENERATOR FUEL · 420 KG', cargoVisible: true, passengers: false,
    wind: { x: -6.5, z: 1.5 }, snow: 0.12, gust: 1.6,
    briefing: 'The summit weather station generator is dry and a storm is '
      + 'building. Four hundred kilos of fuel drums makes her climb like a '
      + 'lift with a piano in it, and the crosswind over the ridge is '
      + 'honest. The Summit Strip is short, high and unforgiving. Flaps, '
      + 'patience, and a slow approach.',
    objective: 'Haul generator fuel to Summit Strip',
  },
  {
    id: 3,
    title: 'Lost in the Pines',
    from: 'summit', to: 'clearing',
    palette: 'dusk',
    cargoKg: 0, cargoLabel: 'EMPTY · SAR KIT', cargoVisible: false, passengers: false,
    wind: { x: 3.5, z: -2.0 }, snow: 0.42, gust: 2.2,
    briefing: 'A snowmobile party is overdue. Their emergency beacon is '
      + 'chirping somewhere in the pines west of the river — follow the '
      + 'beacon bearing and the beeps, faster as you close in. Land in the '
      + 'clearing beside the sled and pick up two survivors before dark.',
    objective: 'Find the SAR beacon and land in the clearing',
    beacon: true,
  },
  {
    id: 4,
    title: 'The Last Light',
    from: 'clearing', to: 'base',
    palette: 'night',
    cargoKg: 160, cargoLabel: '2 SURVIVORS · 160 KG', cargoVisible: false, passengers: true,
    wind: { x: -8.5, z: 3.0 }, snow: 1.0, gust: 3.4,
    briefing: 'Night, and the storm has arrived. Two survivors in the back, '
      + 'one of them hurt. The valley is a white wall — fly the instruments, '
      + 'mind the crosswind, and pick up the amber runway lamps at Kestrel '
      + 'Base. Bring them home.',
    objective: 'Bring the survivors home to Kestrel Base',
  },
];

// Service options between missions: [label, credit cost, apply(state)].
export const SERVICE_OPTIONS = [
  { id: 'fuel30', label: 'Refuel +30%', cost: 1, apply: s => { s.fuel = Math.min(100, s.fuel + 30); } },
  { id: 'repair25', label: 'Patch airframe −25% damage', cost: 1, apply: s => { s.damage = Math.max(0, s.damage - 25); } },
  { id: 'repair60', label: 'Full workshop −60% damage', cost: 2, apply: s => { s.damage = Math.max(0, s.damage - 60); } },
];
export const SERVICE_CREDITS = 3;
