const MICRO = 1e6;

function raplWatts(prev, cur) {
  if (!prev || !cur) return null;
  const dt = (cur.t - prev.t) / 1000;
  if (dt <= 0) return null;
  let de = cur.uj - prev.uj;
  if (de < 0) {
    if (!(cur.max > 0)) return null;
    de += cur.max;
  }
  return de / MICRO / dt;
}

function microWatts(text) {
  const n = Number(String(text || '').trim());
  return isFinite(n) && n >= 0 && String(text || '').trim() !== '' ? n / MICRO : null;
}

function linuxBatteryState(status) {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'charging') return 'charging';
  if (s === 'discharging') return 'discharging';
  return 'plugged';
}

function parsePmset(text) {
  const mm = /(\d{1,3})%;\s*([\w ]+?)\s*;/.exec(String(text || ''));
  if (!mm) return null;
  const s = mm[2].toLowerCase();
  const state = s === 'discharging' ? 'discharging' : s === 'charging' ? 'charging' : 'plugged';
  return { pct: Math.min(100, Number(mm[1])), state };
}

const WINDOWS_CHARGING = [6, 7, 8, 9];

function parseWinBattery(text) {
  const parts = String(text || '').trim().split(/\s+/).map(Number);
  if (parts.length < 2 || !parts.every(isFinite)) return null;
  const status = parts[1];
  const state = status === 1 ? 'discharging' : WINDOWS_CHARGING.indexOf(status) >= 0 ? 'charging' : 'plugged';
  return { pct: Math.max(0, Math.min(100, parts[0])), state };
}

module.exports = { raplWatts, microWatts, linuxBatteryState, parsePmset, parseWinBattery };
