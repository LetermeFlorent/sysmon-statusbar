const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const p = require('../src/power/parse');
const { PowerReader } = require('../src/power/reader');
const g = require('../src/groups');

function fakeSys(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sysmon-sys-'));
  for (const rel in files) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, files[rel] + '\n');
  }
  return root;
}

test('raplWatts divise l energie consommee par le temps ecoule', () => {
  assert.strictEqual(p.raplWatts({ uj: 1000000, t: 0 }, { uj: 91000000, t: 2000, max: 0 }), 45);
});

test('raplWatts rattrape le retour a zero du compteur', () => {
  const w = p.raplWatts({ uj: 900, t: 0 }, { uj: 100, t: 1000, max: 1000 });
  assert.strictEqual(w, 200 / 1e6);
});

test('raplWatts rend null sans echantillon precedent', () => {
  assert.strictEqual(p.raplWatts(undefined, { uj: 5, t: 1, max: 10 }), null);
});

test('microWatts convertit un capteur hwmon en watts', () => {
  assert.strictEqual(p.microWatts('27000000'), 27);
  assert.strictEqual(p.microWatts(''), null);
});

test('parsePmset lit la charge et le sens du courant', () => {
  const out = "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1234)\t78%; discharging; 4:12 remaining present: true";
  assert.deepStrictEqual(p.parsePmset(out), { pct: 78, state: 'discharging' });
  assert.deepStrictEqual(p.parsePmset(" -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining"), { pct: 100, state: 'plugged' });
});

test('parseWinBattery traduit BatteryStatus', () => {
  assert.deepStrictEqual(p.parseWinBattery('64 1'), { pct: 64, state: 'discharging' });
  assert.deepStrictEqual(p.parseWinBattery('64 6'), { pct: 64, state: 'charging' });
  assert.deepStrictEqual(p.parseWinBattery('100 2'), { pct: 100, state: 'plugged' });
  assert.strictEqual(p.parseWinBattery(''), null);
});

test('PowerReader additionne processeur et carte graphique des la deuxieme lecture', () => {
  const root = fakeSys({
    'class/powercap/intel-rapl:0/name': 'package-0',
    'class/powercap/intel-rapl:0/energy_uj': '1000000',
    'class/powercap/intel-rapl:0/max_energy_range_uj': '65532610987',
    'class/powercap/intel-rapl:0:0/name': 'core',
    'class/powercap/intel-rapl:0:0/energy_uj': '5',
    'class/hwmon/hwmon2/name': 'amdgpu',
    'class/hwmon/hwmon2/power1_average': '27000000',
    'class/hwmon/hwmon0/name': 'k10temp'
  });
  const r = new PowerReader('linux', root);
  const first = r.readPower();
  assert.strictEqual(first.totalW, null);
  assert.strictEqual(first.gpuW, 27);
  r.prevRapl[path.join(root, 'class/powercap/intel-rapl:0')].t -= 2000;
  fs.writeFileSync(path.join(root, 'class/powercap/intel-rapl:0/energy_uj'), '91000000');
  const second = r.readPower();
  assert.ok(Math.abs(second.cpuW - 45) < 1);
  assert.ok(Math.abs(second.totalW - 72) < 1);
  fs.rmSync(root, { recursive: true });
});

test('PowerReader rend null sans aucun capteur de puissance', () => {
  const root = fakeSys({ 'class/hwmon/hwmon0/name': 'k10temp' });
  assert.strictEqual(new PowerReader('linux', root).readPower(), null);
  fs.rmSync(root, { recursive: true });
});

test('PowerReader lit la batterie et ignore celle d une souris', () => {
  const root = fakeSys({
    'class/power_supply/AC/type': 'Mains',
    'class/power_supply/hidpp_battery_0/type': 'Battery',
    'class/power_supply/hidpp_battery_0/scope': 'Device',
    'class/power_supply/hidpp_battery_0/capacity': '12',
    'class/power_supply/BAT0/type': 'Battery',
    'class/power_supply/BAT0/capacity': '81',
    'class/power_supply/BAT0/status': 'Charging'
  });
  assert.deepStrictEqual(new PowerReader('linux', root).readBattery(), { pct: 81, state: 'charging' });
  fs.rmSync(root, { recursive: true });
});

test('PowerReader rend null sur un PC fixe sans batterie', () => {
  const root = fakeSys({ 'class/power_supply/AC/type': 'Mains' });
  assert.strictEqual(new PowerReader('linux', root).readBattery(), null);
  fs.rmSync(root, { recursive: true });
});

test('groupKeys ajoute PWR et BAT seulement quand une source existe', () => {
  const conf = {
    show: { cpu: false, gpu: false, disk: false, ram: false, swap: false, power: true, battery: true },
    cpuDevices: [], gpuDevices: [], diskDevices: []
  };
  assert.deepStrictEqual(g.groupKeys(conf, null, { power: true, battery: false }), ['pwr']);
  assert.deepStrictEqual(g.groupKeys(conf, null, { power: true, battery: true }), ['pwr', 'bat']);
  assert.deepStrictEqual(g.groupKeys(conf, null), []);
  assert.strictEqual(g.labelFor('bat'), 'BAT');
});
