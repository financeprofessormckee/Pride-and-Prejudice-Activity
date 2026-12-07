'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

// Run the classroom script with stand-ins for DOM elements and the chart.
const elements = new Map();
const target = {};
const document = {
  getElementById(id) {
    if (!elements.has(id)) {
      elements.set(id, { value: '', addEventListener() {}, setAttribute() {} });
    }
    return elements.get(id);
  },
  querySelectorAll(selector) {
    return selector === '.target-display' ? [target] : [];
  },
};
for (const [id, value] of Object.entries({ contrib: '17500', years: '25', incomeRate: '4' })) {
  document.getElementById(id).value = value;
}
class Chart {
  constructor(element, { data }) {
    this.data = data;
  }
  update() {}
}

const appPath = join(__dirname, '..', 'app.js');
const context = createContext({ document, Chart });
runInContext(readFileSync(appPath, 'utf8'), context, { filename: appPath });
const model = runInContext(`({ futureValueAnnual, balanceSeriesByYear, getChallengeTier,
  render, switchCurrency, chart })`, context);

let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}

function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: got ${actual}, expected ${expected}`);
  checks++;
}

// Three end-of-year deposits yield 100 + 104 + 108.16 at 4%, or
// 100 + 105 + 110.25 at 5%. The first deposit earns no interest in year 1.
for (const [payment, rate, years, expected] of [
  [100, 0.04, 1, 100],
  [100, 0.04, 3, 312.16],
  [100, 0.05, 3, 315.25],
  [100, 0, 3, 300],
  [100, 0.05, 0, 0],
  [0, 0.05, 25, 0],
]) {
  close(model.futureValueAnnual(payment, rate, years), expected,
    `Annuity balance for ${payment} per year at ${rate * 100}% for ${years} years`);
}

const series = model.balanceSeriesByYear(100, 0.05, 3);
equal(series.length, 3, 'The chart has one balance for each contribution year');
for (const [index, balance] of [100, 205, 315.25].entries()) {
  equal(series[index].year, index + 1, `Chart point ${index + 1} has the correct year`);
  close(series[index].bal, balance, `Chart balance after year ${index + 1}`);
}
equal(model.balanceSeriesByYear(100, 0.05, 0).length, 0, 'A zero-year plan has no chart points');

for (const [fraction, label] of [
  [0.4999, 'Insufficient'], [0.50, 'Modest'], [0.7499, 'Modest'],
  [0.75, 'Good'], [0.9999, 'Good'], [1, 'Exceptional'],
]) {
  equal(model.getChallengeTier(fraction, 25000).label, label, `Challenge tier at ${fraction * 100}% of target`);
}

function checkPlan(name, input, expected) {
  for (const [id, value] of Object.entries(input)) elements.get(id).value = String(value);
  model.render();
  equal(elements.get('fv').textContent, expected.fund, `${name}: accumulated fund`);
  equal(elements.get('incomePer').textContent, `${expected.income} / year`, `${name}: income per dependent`);
  equal(target.textContent, expected.target, `${name}: target income`);
  equal(elements.get('challengeResult').className, `challenge-box challenge-${expected.tier}`, `${name}: challenge tier`);
  const { labels, datasets } = model.chart.data;
  equal(labels.length, input.years, `${name}: chart covers the selected years`);
  close(datasets[0].data.at(-1), expected.finalBalance, `${name}: final chart balance`);
}

// Long-plan values come from independently summing each deposit's growth,
// then dividing one year's interest by six. The USD target is $175,000 / 7.
checkPlan('Default USD plan', { contrib: 17500, years: 25, incomeRate: 4 }, {
  fund: '$728,803', income: '$4,859', target: '$25,000', tier: 'insufficient', finalBalance: 728803.395025746,
});
checkPlan('Minimum USD savings at the 50-year limit', { contrib: 17500, years: 50, incomeRate: 4 }, {
  fund: '$2,671,674', income: '$17,811', target: '$25,000', tier: 'modest', finalBalance: 2671673.963996759,
});
checkPlan('Maximum USD savings just short of the target', { contrib: 35000, years: 34, incomeRate: 5 }, {
  fund: '$2,977,344', income: '$24,811', target: '$25,000', tier: 'good', finalBalance: 2977343.578394832,
});
checkPlan('Maximum USD savings reaches the target one year later', { contrib: 35000, years: 35, incomeRate: 5 }, {
  fund: '$3,161,211', income: '$26,343', target: '$25,000', tier: 'exceptional', finalBalance: 3161210.757314574,
});

model.switchCurrency('GBP');
checkPlan('Historical GBP plan', { contrib: 400, years: 35, incomeRate: 5 }, {
  fund: '£36,128', income: '£301', target: '£286', tier: 'exceptional', finalBalance: 36128.122940738,
});

console.log(`${checks} annuity model checks passed.`);
