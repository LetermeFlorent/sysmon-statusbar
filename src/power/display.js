const vscode = require('vscode');
const m = require('../metrics');
const { t } = require('../i18n');
const bar = require('../statusbar');

const GRAY = '#8a8a8a';
const STATE_ICONS = { charging: '$(zap)', discharging: '$(arrow-down)', plugged: '$(plug)' };

function stateName(state) {
  if (state === 'charging') return t('charging');
  if (state === 'discharging') return t('discharging');
  return t('plugged in, not charging');
}

function watts(w) { return w === null ? '--' : Math.round(w) + ' W'; }

function powerPercent(w, maxW) { return w === null ? 0 : Math.min(100, w / maxW * 100); }

function drawPower(power, conf) {
  const w = power ? power.totalW : null;
  const pct = powerPercent(w, conf.powerMaxWatts);
  const spoken = w === null ? t('{0}: no reading', 'PWR') : t('Power: {0} watts', Math.round(w));
  bar.drawGroup('pwr', pct, m.padNum(watts(w), 5), w === null ? GRAY : m.colorFor(pct), conf, spoken);
}

function drawBattery(battery, conf) {
  const text = m.padNum(Math.round(battery.pct) + '%', 4) + ' ' + STATE_ICONS[battery.state];
  const spoken = t('Battery: {0} percent, {1}', Math.round(battery.pct), stateName(battery.state));
  bar.drawGroup('bat', battery.pct, text, m.colorFor(100 - battery.pct), conf, spoken);
}

function md(title) {
  const d = new vscode.MarkdownString(undefined, true);
  d.appendMarkdown('**' + title + '**\n\n');
  return d;
}

function powerTip(power, conf) {
  const d = md(t('Power draw'));
  if (power.hasCpu) d.appendMarkdown(t('Processor: {0}', watts(power.cpuW)) + '\n\n');
  if (power.hasGpu) d.appendMarkdown(t('Graphics card: {0}', watts(power.gpuW)) + '\n\n');
  d.appendMarkdown(t('Total: {0}', watts(power.totalW)) + '\n\n');
  d.appendMarkdown(t('Full bar at {0} W, setting sysmon.powerMaxWatts', conf.powerMaxWatts) + '\n\n');
  d.appendMarkdown(t('Measured parts only: screen, motherboard, disks and fans are not counted.') + '\n\n');
  d.appendMarkdown(t('Source: {0}', t('RAPL energy counter and GPU hwmon sensor')));
  return d;
}

function batteryTip(battery) {
  const d = md(t('Battery'));
  d.appendMarkdown(t('Charge: {0} %', Math.round(battery.pct)) + '\n\n');
  d.appendMarkdown(stateName(battery.state));
  return d;
}

module.exports = { drawPower, drawBattery, powerTip, batteryTip, powerPercent, STATE_ICONS };
