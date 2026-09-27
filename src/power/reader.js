const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const p = require('./parse');

const GPU_DRIVERS = ['amdgpu', 'radeon', 'i915', 'xe', 'nouveau'];
const WIN_BATTERY_QUERY = '$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { "$($b.EstimatedChargeRemaining) $($b.BatteryStatus)" }';
const WIN_BATTERY_MS = 60000;
const MAC_BATTERY_MS = 30000;

function readText(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return null; }
}

function list(dir) {
  try { return fs.readdirSync(dir).sort(); } catch (_) { return []; }
}

function findRapl(root) {
  const base = path.join(root, 'class/powercap');
  return list(base)
    .filter((d) => /^intel-rapl:\d+$/.test(d) && /^package/.test(readText(path.join(base, d, 'name')) || ''))
    .map((d) => path.join(base, d))
    .filter((d) => readText(path.join(d, 'energy_uj')) !== null);
}

function findGpuPower(root) {
  const base = path.join(root, 'class/hwmon');
  const files = [];
  for (const d of list(base)) {
    if (GPU_DRIVERS.indexOf(readText(path.join(base, d, 'name'))) < 0) continue;
    for (const f of ['power1_average', 'power1_input']) {
      const file = path.join(base, d, f);
      if (p.microWatts(readText(file)) !== null) { files.push(file); break; }
    }
  }
  return files;
}

function findBattery(root) {
  const base = path.join(root, 'class/power_supply');
  for (const d of list(base)) {
    const dir = path.join(base, d);
    if (readText(path.join(dir, 'type')) !== 'Battery' || readText(path.join(dir, 'scope')) === 'Device') continue;
    if (readText(path.join(dir, 'capacity')) !== null) return dir;
  }
  return null;
}

class PowerReader {
  constructor(platform, sysRoot) {
    this.platform = platform || os.platform();
    this.root = sysRoot || '/sys';
    this.found = null;
    this.prevRapl = {};
    this.battery = null;
    this.batteryAt = 0;
    this.busy = false;
  }

  _discover() {
    if (this.found) return this.found;
    this.found = this.platform === 'linux'
      ? { rapl: findRapl(this.root), gpu: findGpuPower(this.root), battery: findBattery(this.root) }
      : { rapl: [], gpu: [], battery: null };
    return this.found;
  }

  readPower() {
    const f = this._discover();
    if (!f.rapl.length && !f.gpu.length) return null;
    const now = Date.now();
    let cpuW = f.rapl.length ? 0 : null;
    for (const dir of f.rapl) {
      const cur = { uj: Number(readText(path.join(dir, 'energy_uj'))), t: now, max: Number(readText(path.join(dir, 'max_energy_range_uj'))) };
      const w = isFinite(cur.uj) ? p.raplWatts(this.prevRapl[dir], cur) : null;
      if (isFinite(cur.uj)) this.prevRapl[dir] = cur;
      cpuW = cpuW === null || w === null ? null : cpuW + w;
    }
    let gpuW = f.gpu.length ? 0 : null;
    for (const file of f.gpu) {
      const w = p.microWatts(readText(file));
      gpuW = gpuW === null || w === null ? null : gpuW + w;
    }
    const parts = [cpuW, gpuW].filter((w) => w !== null);
    const waiting = (f.rapl.length && cpuW === null) || (f.gpu.length && gpuW === null);
    return { cpuW, gpuW, totalW: waiting ? null : parts.reduce((a, b) => a + b, 0), hasCpu: f.rapl.length > 0, hasGpu: f.gpu.length > 0 };
  }

  readBattery() {
    if (this.platform === 'linux') {
      const dir = this._discover().battery;
      if (!dir) return null;
      const pct = Number(readText(path.join(dir, 'capacity')));
      if (!isFinite(pct)) return null;
      return { pct: Math.min(100, pct), state: p.linuxBatteryState(readText(path.join(dir, 'status'))) };
    }
    if (this.platform === 'win32') this._query(WIN_BATTERY_MS, 'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WIN_BATTERY_QUERY], p.parseWinBattery);
    else if (this.platform === 'darwin') this._query(MAC_BATTERY_MS, 'pmset', ['-g', 'batt'], p.parsePmset);
    return this.battery;
  }

  _query(everyMs, file, args, parse) {
    const now = Date.now();
    if (this.busy || now - this.batteryAt < everyMs) return;
    this.busy = true;
    this.batteryAt = now;
    cp.execFile(file, args, { timeout: 15000, windowsHide: true }, (err, stdout) => {
      this.busy = false;
      this.battery = err ? null : parse(stdout);
    });
  }

  reset() {
    this.found = null;
    this.prevRapl = {};
    this.batteryAt = 0;
  }
}

module.exports = { PowerReader, WIN_BATTERY_QUERY };
