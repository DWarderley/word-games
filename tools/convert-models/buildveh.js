// Convert the downloaded vehicle packs into compressed per-vehicle GLB files for the game.
const puppeteer = require('puppeteer-core'); const fs = require('fs'); const { execFileSync } = require('child_process');
const OUT = '/Users/dave/Documents/Projects/Word Game/models/vehicles';
const RAW = '/private/tmp/claude-501/s/320146438081/scratchpad/conv/raw';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(RAW, { recursive: true });

const MF = (id, path) => ({ id, src: `MetroFleet/Meshes/${path}.fbx`, lod0: true });
const AW = (id, file) => ({ id, src: `Awbmecreations/Mobile Optimize-Free Low Poly Cars/Models/${file}.fbx`, texAll: 'Awbmecreations/Mobile Optimize-Free Low Poly Cars/Texture/Color.png' });
const SF = (id, file, colour) => ({ id, src: `LowpolyScifiVehicles/Art/Model/${file}.fbx`,
  tex: { 'main-color': `LowpolyScifiVehicles/Art/Texture/main-color-${colour === 'green' ? 1 : 2} copy.png`, 'parts-color': 'LowpolyScifiVehicles/Art/Texture/parts-color-1 copy.png' } });
const TK = (id, n) => ({ id, src: "MARCIN'S Assets/10 Tanks Asset Pack/Models/10 Tanks.fbx", node: `tank_${n}`, texAll: "MARCIN'S Assets/10 Tanks Asset Pack/Materials/texture.png" });
const RC = (id, node, colour) => ({ id, src: 'Race Car Package/Race Car Package.fbx', node, maxTex: 256, tex: { [{ black: 'Mat.5', blue: 'Mat.5_1', red: 'Mat.5_2', yellow: 'Mat.5_3' }[colour]]: `Race Car Package/Textures/${colour} car.png`, 'Mat.5': 'Race Car Package/Textures/black car.png' } });

const ENTRIES = [
  MF('fireEngine', 'Emergency/MF_FireEngine_01'), MF('ambulance', 'Emergency/MF_Ambulance_01'), MF('police', 'Emergency/MF_PoliceVehicle_01'),
  MF('bus', 'PublicTransport/MF_CityBus_01'), MF('taxi', 'Civilian/MF_Taxi_01'), MF('pickup', 'Civilian/MF_Pickup_01'),
  MF('towTruck', 'Commercial/MF_TowTruck_01'), MF('forklift', 'Industrial/MF_Forklift_01'), MF('binLorry', 'Commercial/MF_GarbageTruck_01'),
  MF('electricCar', 'Civilian/MF_ElectricCityCar_01'), MF('hatchback', 'Civilian/MF_Hatchback_01'), MF('saloon', 'Civilian/MF_Sedan_01'),
  MF('fourByFour', 'Civilian/MF_SUV_01'), MF('lorry', 'Commercial/MF_BoxTruck_01'), MF('deliveryVan', 'Commercial/MF_DeliveryVan_01'),
  MF('flatbed', 'Commercial/MF_FlatbedTruck_01'), MF('utilityTruck', 'Commercial/MF_MiniUtilityTruck_01'), MF('roadSweeper', 'Commercial/MF_RoadSweeper_01'),
  MF('tanker', 'Commercial/MF_Tanker_01'), MF('schoolBus', 'PublicTransport/MF_SchoolBus_01'),
  AW('aeroplane', 'Air Plane_1'), AW('monsterTruck', 'Monster Truck_12'), AW('classicCar', 'Classic Car_9'), AW('littleCar', 'Hatchback Car_15'),
  AW('armyTruck', 'Military Vehicle_3'), AW('van', 'N Van_10'), AW('fastCar', 'N_Muscle Car_10'), AW('bigPickup', 'Pick Up_11'),
  AW('police2', 'Police Car N_4'), AW('sportsCar', 'Sport Car_39'),
  RC('racingCar', 'Car_2', 'red'), RC('racingCarBlue', 'Car_1', 'blue'), RC('racingCarYellow', 'Car_3', 'yellow'), RC('racingCarBlack', 'Car', 'black'),
  SF('spaceCar', 'car/car-1', 'blue'), SF('rocketCar', 'car/car-3', 'green'), SF('moonBuggy', 'car/car-5', 'blue'),
  SF('airship', 'airship/airship-1', 'green'), SF('airship2', 'airship/airship-2', 'blue'),
  SF('spaceTank', 'tank/tank-2', 'blue'), SF('spaceTank2', 'tank/tank-3', 'green'), SF('spaceTank3', 'tank/tank-4', 'blue'),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => TK('tank' + n, n)),
];
const ROT = JSON.parse(fs.existsSync(__dirname + '/rot.json') ? fs.readFileSync(__dirname + '/rot.json') : '{}');   // per-vehicle facing fixes (degrees)

(async () => {
  const only = process.argv.slice(2);
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000 });
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8770/vehicles.html'); await p.waitForFunction('window.ready');
  const manifest = fs.existsSync(OUT + '/manifest.json') ? JSON.parse(fs.readFileSync(OUT + '/manifest.json')) : {};
  for (const e of ENTRIES) {
    if (only.length && !only.includes(e.id)) continue;
    e.rotY = (ROT[e.id] || 0) * Math.PI / 180;
    try {
      const r = await p.evaluate(e => window.convert(e), e);
      const raw = `${RAW}/${e.id}.glb`; fs.writeFileSync(raw, Buffer.from(r.b64, 'base64'));
      execFileSync('npx', ['gltfpack', '-i', raw, '-o', `${OUT}/${e.id}.glb`, '-cc', '-kn', '-km'], { cwd: __dirname, stdio: 'pipe' });
      const kb = Math.round(fs.statSync(`${OUT}/${e.id}.glb`).size / 1024), rawKb = Math.round(fs.statSync(raw).size / 1024);
      manifest[e.id] = { size: r.size, tris: r.tris, draws: r.draws, kb };
      console.log(`${e.id.padEnd(16)} ${String(r.size).padEnd(18)} tris ${String(r.tris).padStart(6)}  draws ${String(r.draws).padStart(2)}  ${rawKb} KB -> ${kb} KB`);
    } catch (err) { console.log(e.id, 'FAILED', String(err.message || err).slice(0, 300)); }
  }
  fs.writeFileSync(OUT + '/manifest.json', JSON.stringify(manifest, null, 1));
  await b.close();
})();
