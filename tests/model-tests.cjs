'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

// Run the classroom script with stand-ins for DOM elements and the chart. Each element
// keeps its event handlers, so the checks can use the controls the way a student does.
function fakeElement(value = '') {
  const handlers = {};
  return {
    value,
    attributes: {},
    setAttribute(name, text) { this.attributes[name] = text; },
    addEventListener(type, handler) { (handlers[type] ??= []).push(handler); },
    fire(type, event = { target: this }) { return (handlers[type] ?? []).map(handler => handler(event)); },
  };
}

// Like a browser slider, this one reads back its nearest step: set to $20,001, it gives $20,000.
function fakeSlider(min, max, step) {
  let position = min;
  return Object.defineProperty(Object.assign(fakeElement(), { min, max, step }), 'value', {
    get() {
      const nearest = this.min + Math.round((position - this.min) / this.step) * this.step;
      return String(Math.min(this.max, Math.max(this.min, nearest)));
    },
    set(value) { position = Number(value); },
  });
}

class Chart {
  constructor(element, { data, options }) {
    this.data = data;
    this.options = options;
  }
  update() {}
}

// Open the page. The controls start with the values in index.html.
const appPath = join(__dirname, '..', 'app.js');
function openPage(globals) {
  const elements = new Map([
    ['contrib', fakeSlider(17500, 35000, 500)],
    ['years', fakeSlider(1, 50, 1)],
  ]);
  const currencies = { USD: fakeElement('USD'), GBP: fakeElement('GBP') };
  currencies.USD.checked = true;
  const target = {};
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, fakeElement());
      return elements.get(id);
    },
    querySelectorAll(selector) {
      if (selector === 'input[name="currency"]') return Object.values(currencies);
      return selector === '.target-display' ? [target] : [];
    },
  };
  for (const [id, value] of Object.entries({
    contrib: '17500', contribNum: '17500', years: '25', yearsNum: '25', incomeRate: '4',
  })) {
    document.getElementById(id).value = value;
  }
  // The browser window. Its handlers run before those of the element that was pressed.
  const page = fakeElement();
  const context = createContext({ document, window: page, ...globals });
  runInContext(readFileSync(appPath, 'utf8'), context, { filename: appPath });
  return { elements, currencies, target, page, context };
}

const { elements, currencies, target, page, context } = openPage({ Chart });
const model = runInContext(`({ futureValueAnnual, balanceSeriesByYear, getChallengeTier,
  requirementsForTarget, render, switchCurrency, chart })`, context);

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
  equal(elements.get('contributed').textContent, expected.contributed, `${name}: total contributed`);
  equal(elements.get('interest').textContent, expected.interest, `${name}: earned from interest`);
  equal(elements.get('incomePer').textContent, `${expected.income} / year`, `${name}: income per dependent`);
  equal(target.textContent, expected.target, `${name}: target income`);
  equal(elements.get('challengeResult').className, `challenge-box challenge-${expected.tier}`, `${name}: challenge tier`);
  const { labels, datasets } = model.chart.data;
  equal(labels.length, input.years, `${name}: chart covers the selected years`);
  close(datasets[0].data.at(-1), expected.finalBalance, `${name}: final chart balance`);
}

// Long-plan values come from independently summing each deposit's growth,
// then dividing one year's interest by six. The USD target is $175,000 / 7.
// Contributed is the payment times the years; the rest of the fund is interest.
checkPlan('Default USD plan', { contrib: 17500, years: 25, incomeRate: 4 }, {
  fund: '$728,803', contributed: '$437,500', interest: '$291,303 (40% of the fund)',
  income: '$4,859', target: '$25,000', tier: 'insufficient', finalBalance: 728803.395025746,
});
checkPlan('Minimum USD savings at the 50-year limit', { contrib: 17500, years: 50, incomeRate: 4 }, {
  fund: '$2,671,674', contributed: '$875,000', interest: '$1,796,674 (67% of the fund)',
  income: '$17,811', target: '$25,000', tier: 'modest', finalBalance: 2671673.963996759,
});
checkPlan('Maximum USD savings just short of the target', { contrib: 35000, years: 34, incomeRate: 5 }, {
  fund: '$2,977,344', contributed: '$1,190,000', interest: '$1,787,344 (60% of the fund)',
  income: '$24,811', target: '$25,000', tier: 'good', finalBalance: 2977343.578394832,
});
checkPlan('Maximum USD savings reaches the target one year later', { contrib: 35000, years: 35, incomeRate: 5 }, {
  fund: '$3,161,211', contributed: '$1,225,000', interest: '$1,936,211 (61% of the fund)',
  income: '$26,343', target: '$25,000', tier: 'exceptional', finalBalance: 3161210.757314574,
});

model.switchCurrency('GBP');
checkPlan('Historical GBP plan', { contrib: 400, years: 35, incomeRate: 5 }, {
  fund: '£36,128', contributed: '£14,000', interest: '£22,128 (61% of the fund)',
  income: '£301', target: '£286', tier: 'exceptional', finalBalance: 36128.122940738,
});

// Reaching the target. One year's interest must pay $25,000 to each of six dependents, so
// the fund has to be $150,000 / 4% = $3,750,000, or $150,000 / 5% = $3,000,000.
close(model.requirementsForTarget(17500, 0.04, 25, 25000).fundNeeded, 3750000, 'Fund needed at 4%');
close(model.requirementsForTarget(17500, 0.05, 25, 25000).fundNeeded, 3000000, 'Fund needed at 5%');
equal(model.requirementsForTarget(0, 0.05, 25, 25000).yearsNeeded, Infinity, 'Saving nothing never reaches the target');

// The contribution and the years needed are whole numbers, and each must be just enough: one
// dollar, pound or year less falls short. Try every slider position, building each fund one
// deposit at a time instead of using the annuity formula.
function reaches(goal, payment, rate, years) {
  let fund = 0;
  for (let waited = 0; waited < years; waited++) fund += payment * (1 + rate) ** waited;
  return fund * rate / 6 >= goal;
}
function steps(first, last, step) {
  return Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step);
}
for (const [currency, goal, payments] of [
  ['USD', 175000 / 7, steps(17500, 35000, 500)],
  ['GBP', 2000 / 7, steps(200, 400, 10)],
]) {
  for (const rate of [0.04, 0.05]) {
    const wrongPayments = steps(1, 50, 1).filter(years => {
      const { pmtNeeded } = model.requirementsForTarget(payments[0], rate, years, goal);
      return !reaches(goal, pmtNeeded, rate, years) || reaches(goal, pmtNeeded - 1, rate, years);
    });
    equal(wrongPayments.join(), '', `${currency} at ${rate * 100}%: smallest contribution for every number of years`);
    const wrongYears = payments.filter(payment => {
      const { yearsNeeded } = model.requirementsForTarget(payment, rate, 1, goal);
      return !reaches(goal, payment, rate, yearsNeeded) || reaches(goal, payment, rate, yearsNeeded - 1);
    });
    equal(wrongYears.join(), '', `${currency} at ${rate * 100}%: fewest years for every slider contribution`);
  }
}

// The remaining checks use the page's own controls and read what it shows. set() sends the
// event a browser sends while a value is changing, and leave() the one sent on leaving a box.
function shown(id) { return elements.get(id).textContent; }
function click(id) { return elements.get(id).fire('click'); }
function leave(id) { elements.get(id).fire('change'); }
function set(id, value) {
  elements.get(id).value = String(value);
  elements.get(id).fire('input');
}
function enterPlan(contribution, years, rate) {
  set('contribNum', contribution);
  set('yearsNum', years);
  set('incomeRate', rate);
}

// The advice under the result offers only changes the tool allows: a contribution up to
// $35,000 or £400, or up to 50 years. Each comment gives the exact figures behind the case,
// which a financial calculator will confirm.
function checkAdvice(currency, contribution, years, rate, expected) {
  currencies[currency].fire('change');
  enterPlan(contribution, years, rate);
  const result = elements.get('challengeResult').innerHTML;
  const advice = result.match(/class="shortfall">(.*)<\/span>/)?.[1] ?? 'none';
  equal(advice.slice(0, expected.length), expected, `Advice for ${currency} ${contribution}, ${years} years, ${rate}%`);
}
// Needs $90,044.86 a year, or 58 years. Neither is allowed. At 5% the fund is $835,223, which
// pays $6,960 each, or 28% of $25,000.
const neither = " Within the tool's limits, neither a larger contribution nor more years is enough alone.";
const alsoMore = ' of the target, so you would also need to save more or for longer.';
checkAdvice('USD', 17500, 25, 4, `To reach the target you would need a fund of $3,750,000.${neither}` +
  ` The 5% rate alone gets this plan to 28%${alsoMore}`);
// Needs $62,857.37 a year. The fund is $2,951,990 after 46 years and $3,117,090 after 47.
checkAdvice('USD', 17500, 25, 5, 'To reach the target: keep saving $17,500 a year for 47 years (22 more).');
// Needs $24,563.25 a year, or 58 years.
checkAdvice('USD', 17500, 50, 4, 'To reach the target: save $24,564 a year for 50 years ($7,064 more).');
// Needs $35,775.75 a year. The fund is $3,668,686 after 42 years and $3,850,433 after 43.
checkAdvice('USD', 35000, 42, 4, 'To reach the target: keep saving $35,000 a year for 43 years (1 more).');
// Needs $33,215.12 a year. The fund is $2,875,090 after 36 years and $3,048,844 after 37.
checkAdvice('USD', 30000, 35, 5, 'To reach the target: save $33,216 a year for 35 years ($3,216 more), ' +
  'or keep saving $30,000 a year for 37 years (2 more).');
// $24,834 a year builds $2,999,942 in 40 years. One more dollar a year builds $3,000,062.
checkAdvice('USD', 24834, 40, 5, 'To reach the target: save $24,835 a year for 40 years ($1 more), ' +
  'or keep saving $24,834 a year for 41 years (1 more).');
checkAdvice('USD', 24835, 40, 5, 'none');
// Needs $35,775.75 a year, or 51 years. At 5% the fund is $3,177,946, more than $3,000,000.
checkAdvice('USD', 23500, 42, 4, `To reach the target you would need a fund of $3,750,000.${neither}` +
  ' The 5% rate alone is enough: it gets this plan to 106% of the target.');
// At 5% the fund is $2,985,106, which is 99.5% of the target and must not read as reaching it.
checkAdvice('USD', 22074, 42, 4, `To reach the target you would need a fund of $3,750,000.${neither}` +
  ` The 5% rate alone gets this plan to just under 100%${alsoMore}`);
// Six dependents at £2,000 / 7 each need £42,857 at 4%, or £34,286 at 5%: £379.60 a year for 35 years.
checkAdvice('GBP', 200, 25, 4, `To reach the target you would need a fund of £42,857.${neither}` +
  ` The 5% rate alone gets this plan to 28%${alsoMore}`);
checkAdvice('GBP', 379, 35, 5, 'To reach the target: save £380 a year for 35 years (£1 more), ' +
  'or keep saving £379 a year for 36 years (1 more).');
checkAdvice('GBP', 380, 35, 5, 'none');

// Typed amounts count to the dollar, although the slider can only show $20,000. For 30 years
// at 5%, $20,001 a year builds $1,328,843 and $20,000 a year builds $1,328,777.
currencies.USD.fire('change');
enterPlan(20001, 30, 5);
equal(shown('contribVal'), '$20,001 per year', 'A typed contribution is used exactly');
equal(shown('contribPct'), '(11.4% of income)', 'A typed contribution is shown as a share of $175,000');
equal(shown('fv'), '$1,328,843', 'The fund is built from the typed contribution');
equal(elements.get('contrib').attributes['aria-valuetext'], '$20,001 per year (11.4% of income)',
  'Screen readers hear the typed contribution');

// An entry outside the limits changes nothing while it is being typed. On leaving the box the
// nearest limit is used, and a box left blank keeps the value it had.
function errorShown(id) {
  const error = elements.get(id);
  return error.hidden ? '' : error.textContent;
}
const boxes = {
  contribNum: { value: 'contribVal', error: 'contribErr', before: '$20,001 per year',
    rule: 'Enter a whole amount between $17,500 and $35,000.' },
  yearsNum: { value: 'yearsVal', error: 'yearsErr', before: '30 years',
    rule: 'Enter a whole number of years between 1 and 50.' },
};
for (const [id, typed, used, after] of [
  ['contribNum', '17499', '$17,500', '$17,500 per year'],
  ['contribNum', '35001', '$35,000', '$35,000 per year'],
  ['contribNum', '', '$20,001', '$20,001 per year'],
  ['yearsNum', '0', '1', '1 year'],
  ['yearsNum', '51', '50', '50 years'],
  ['yearsNum', '', '30', '30 years'],
]) {
  const { value, error, before, rule } = boxes[id];
  const box = elements.get(id);
  const entry = `${id} "${typed}"`;
  enterPlan(20001, 30, 5);
  set(id, typed);
  equal(shown(value), before, `${entry}: results wait while typing`);
  equal(errorShown(error), rule, `${entry}: the limits are stated while typing`);
  equal(box.attributes['aria-invalid'], 'true', `${entry}: the box is marked invalid`);
  leave(id);
  equal(shown(value), after, `${entry}: value used on leaving the box`);
  equal(errorShown(error), `${rule} Using ${used}.`, `${entry}: the message names the value used`);
  equal(box.value, used.replace(/\D/g, ''), `${entry}: the box shows the value used`);
  set(id, box.value);
  equal(errorShown(error), '', `${entry}: typing an allowed value clears the message`);
  equal(box.attributes['aria-invalid'], 'false', `${entry}: typing an allowed value clears the invalid mark`);
}
enterPlan('20000.6', '29.6', 5);
equal(shown('contribVal'), '$20,001 per year', 'A typed contribution is rounded to a whole dollar');
equal(shown('yearsVal'), '30 years', 'A typed number of years is rounded to a whole year');

set('years', 40);
equal(elements.get('yearsNum').value, '40', 'The years box follows its slider');
equal(elements.get('contribNum').value, '20001', 'Moving the years slider keeps a typed contribution');
set('contrib', 25000);
equal(shown('contribVal'), '$25,000 per year', 'Moving the contribution slider replaces a typed contribution');
equal(elements.get('contribNum').value, '25000', 'The contribution box follows its slider');

// Three plans for the comparison and the summary students submit. A financial calculator
// gives the same funds: for plan B, N = 40, I/Y = 5 and PMT = 24,835 give FV = 3,000,062.
const planA = { contribution: '$17,500', share: '10.0%', years: 50, rate: '4.0%', fund: '$2,671,674',
  contributed: '$875,000', interest: '$1,796,674', income: '$17,811', percent: '71%', result: 'Modest' };
const planB = { contribution: '$24,835', share: '14.2%', years: 40, rate: '5.0%', fund: '$3,000,062',
  contributed: '$993,400', interest: '$2,006,662', income: '$25,001', percent: '100%', result: 'Exceptional' };
const planC = { contribution: '$30,000', share: '17.1%', years: 35, rate: '5.0%', fund: '$2,709,609',
  contributed: '$1,050,000', interest: '$1,659,609', income: '$22,580', percent: '90%', result: 'Good' };

function summaryOf(name, plan, goal = '$25,000') {
  return `${name}
Inputs:
- Contribution: ${plan.contribution}/year (${plan.share} of income)
- Years: ${plan.years}
- Interest rate: ${plan.rate}
- Dependents: 6

Outputs:
- Accumulated fund: ${plan.fund}
- You contributed: ${plan.contributed}
- Earned from interest: ${plan.interest}
- Annual income per dependent: ${plan.income} (${plan.percent} of ${goal} target)
- Challenge result: ${plan.result}`;
}
function rowOf(name, plan) {
  return [name, plan.contribution, plan.years, plan.rate, plan.fund, plan.contributed, plan.interest,
    plan.income, `${plan.result} (${plan.percent})`].join(' | ');
}
function checkSummary(expected, message) {
  equal(shown('summary'), expected.join('\n\n'), message);
}
function checkTable(expected, message) {
  const rows = elements.get('compareBody').innerHTML.split('</tr>').slice(0, -1);
  equal(rows.map(row => row.split(/<[^>]*>/).filter(Boolean).join(' | ')).join('\n'), expected.join('\n'), message);
}
// Each line is written as "years: final balance", in the order current, A, B.
function checkChart(years, lines, message) {
  const { labels, datasets } = model.chart.data;
  equal(labels.length, years, `${message}: the axis fits the longest plan`);
  equal(datasets.map(({ data }) => `${data.length}: ${Math.round(data.at(-1) ?? 0)}`).join(', '), lines,
    `${message}: each line ends at its own fund`);
}

enterPlan(17500, 50, 4);
checkSummary([summaryOf('Current settings', planA)], 'With nothing saved, the summary is the current settings');
click('saveA');
equal(shown('compareStatus'), 'Saved the current settings as Scenario A.', 'Saving is announced');
equal(shown('clearNote'), 'Saved: Scenario A.', 'The page lists what is saved');
checkSummary([summaryOf('Scenario A', planA)], 'The summary does not repeat settings that were just saved');
for (const plan of [[17501, 50, 4], [17500, 49, 4], [17500, 50, 5]]) {
  enterPlan(...plan);
  equal(shown('summary').includes('\n\nCurrent settings\n'), true, `One changed setting counts as a new plan: ${plan}`);
}
enterPlan(24835, 40, 5);
checkSummary([summaryOf('Scenario A', planA), summaryOf('Current settings', planB)],
  'With one scenario saved, the summary adds the current settings');
click('saveB');
enterPlan(30000, 35, 5);
checkSummary([summaryOf('Scenario A', planA), summaryOf('Scenario B', planB)],
  'With both saved, the summary holds only Scenarios A and B');
checkTable([rowOf('Current settings', planC), rowOf('Scenario A', planA), rowOf('Scenario B', planB)],
  'The table compares the current settings with both saved plans');
checkChart(50, '35: 2709609, 50: 2671674, 40: 3000062', 'Chart with two saved plans');
equal(elements.get('chart').attributes['aria-label'],
  'Line chart: accumulated fund balance over 35 years at 5% growth, rising from $30,000 after year 1 to ' +
  '$2,709,609 in the final year. Scenario A (dashed): 50 years at 4%, ending at $2,671,674. ' +
  'Scenario B (dashed): 40 years at 5%, ending at $3,000,062.', 'The chart description covers all three plans');
click('saveA');
checkTable([rowOf('Current settings', planC), rowOf('Scenario A', planC), rowOf('Scenario B', planB)],
  'Saving to A again replaces it and leaves B alone');

// Saved lines are drawn over the current one, where they would otherwise be hidden just after
// saving, and each has a marker at its last year only.
{
  const { datasets } = model.chart.data;
  for (const [index, name] of [[1, 'A'], [2, 'B']]) {
    equal(datasets[index].order < datasets[0].order, true, `Scenario ${name} is drawn on top of the current line`);
    const last = datasets[index].data.length - 1;
    const radius = dataIndex => datasets[index].pointRadius({ dataIndex, dataset: datasets[index] });
    equal(radius(last) > 0 && radius(last - 1) === 0, true, `Scenario ${name} is marked at its last year`);
  }
  equal(model.chart.options.maintainAspectRatio, false, 'The page, not the screen width, sets the chart height');
}

// Changing the currency keeps every plan at the same share of income, in whole pounds: $30,000 is
// 17.14% of $175,000, and 17.14% of £2,000 is £342.86. By calculator, N = 35, I/Y = 5 and
// PMT = 343 give FV = 30,980, and N = 40 with PMT = 284 (from $24,835) gives 34,307.
const poundsC = { contribution: '£343', years: 35, rate: '5.0%', fund: '£30,980',
  contributed: '£12,005', interest: '£18,975', income: '£258', percent: '90%', result: 'Good' };
const poundsB = { contribution: '£284', years: 40, rate: '5.0%', fund: '£34,307',
  contributed: '£11,360', interest: '£22,947', income: '£286', percent: '100%', result: 'Exceptional' };
currencies.GBP.fire('change');
checkTable([rowOf('Current settings', poundsC), rowOf('Scenario A', poundsC), rowOf('Scenario B', poundsB)],
  'Changing the currency converts all three plans');
equal(shown('compareStatus'),
  'Current settings and saved scenarios converted to pounds at the same share of income.', 'The conversion is announced');
equal(shown('clearNote'), 'Saved: Scenario A and Scenario B.', 'Both plans are still listed as saved');
equal(elements.get('contribNum').value, '343', 'The contribution box shows the converted amount');
checkChart(40, '35: 30980, 35: 30980, 40: 34307', 'Chart after changing the currency');

// £343 is $30,012.50, so converting the rounded pounds would drift. The first amounts return.
for (const round of [1, 2, 3]) {
  currencies.USD.fire('change');
  checkTable([rowOf('Current settings', planC), rowOf('Scenario A', planC), rowOf('Scenario B', planB)],
    `Round trip ${round} returns the original dollars`);
  currencies.GBP.fire('change');
}
// A plan saved in pounds after converting still belongs to its original dollars, but a new amount
// typed in pounds is converted itself: £350 / £2,000 of $175,000 is $30,625.
click('saveB');
set('contribNum', 350);
currencies.USD.fire('change');
equal(shown('contribVal'), '$30,625 per year', 'An amount typed in pounds is converted to dollars');
checkTable([rowOf('Current settings', { contribution: '$30,625', years: 35, rate: '5.0%', fund: '$2,766,059',
  contributed: '$1,071,875', interest: '$1,694,184', income: '$23,050', percent: '92%', result: 'Good' }),
rowOf('Scenario A', planC), rowOf('Scenario B', planC)], 'A plan saved in pounds returns to its original dollars');
currencies.GBP.fire('change');
equal(shown('contribVal'), '£350 per year', 'An amount typed in pounds survives the round trip');
click('clearSaved');
equal(shown('incomeFormula'), '£2,000', 'The case uses the 1813 income');
equal(target.textContent, '£286', 'The case uses the 1813 target');
equal(shown('contribRange'), 'Type any whole amount between £200 and £400.', 'The hint gives the limits in pounds');
set('contribNum', 401);
leave('contribNum');
equal(errorShown('contribErr'), 'Enter a whole amount between £200 and £400. Using £400.',
  'Typed amounts have limits in pounds');

// Reset goes back to £200 a year, 25 years and 4%, and keeps what was saved.
const saved = { contribution: '£400', share: '20.0%', years: 35, rate: '5.0%', fund: '£36,128',
  contributed: '£14,000', interest: '£22,128', income: '£301', percent: '105%', result: 'Exceptional' };
const defaults = { contribution: '£200', share: '10.0%', years: 25, rate: '4.0%', fund: '£8,329',
  contributed: '£5,000', interest: '£3,329', income: '£56', percent: '19%', result: 'Insufficient' };
click('saveB');
set('yearsNum', 51);
click('reset');
checkTable([rowOf('Current settings', defaults), rowOf('Scenario B', saved)], 'Reset restores the defaults and keeps B');
checkSummary([summaryOf('Scenario B', saved, '£286'), summaryOf('Current settings', defaults, '£286')],
  'The summary is in pounds');
equal(errorShown('contribErr') + errorShown('yearsErr'), '', 'Reset clears both error messages');
equal(elements.get('contribNum').value, '200', 'Reset updates the contribution box');
equal(elements.get('yearsNum').value, '25', 'Reset updates the years box');

equal(elements.get('clearSaved').disabled, false, 'Clearing is offered while a scenario is saved');
click('clearSaved');
checkTable([rowOf('Current settings', defaults)], 'Clearing leaves only the current settings');
equal(shown('clearNote'), 'Nothing saved yet.', 'The page says nothing is saved');
equal(elements.get('clearSaved').disabled, true, 'Clearing is not offered when nothing is saved');

// The first press of Save after an entry outside the limits. Leaving the box adds a line of error
// text, and if the page moves before the button is released the browser drops the click. So the
// page must hold still until the click, and the plan saved must still use the corrected value.
currencies.USD.fire('change');
enterPlan(20000, 30, 5);
const button = { closest: () => ({}) };
const elsewhere = { closest: () => null };
let later;
context.setTimeout = callback => { later = callback; };
for (const [id, typed, unchanged, cell] of [
  ['contribNum', 99999, '$20,000', '$35,000 | 30'],
  ['yearsNum', 60, '30 years', '$20,000 | 50'],
]) {
  enterPlan(20000, 30, 5);
  set(id, typed);
  const { value, error } = boxes[id];
  const before = errorShown(error);
  page.fire('mousedown', { button: 0, target: button });
  leave(id);
  equal(errorShown(error), before, `${id}: the message does not grow while a button is held down`);
  equal(shown(value).startsWith(unchanged), true, `${id}: the results hold still while a button is held down`);
  page.fire('mouseup', { button: 0, target: button });
  page.fire('click', { target: button });
  click('saveA');
  equal(elements.get('compareBody').innerHTML.replace(/<[^>]*>/g, ' | ').replace(/( \| )+/g, ' | ')
    .includes(`Scenario A | ${cell} |`), true, `${id}: the first press saves the corrected plan`);
}
// Dragging off the button sends no click, but the entry is still corrected.
set('yearsNum', 60);
page.fire('mousedown', { button: 0, target: button });
leave('yearsNum');
page.fire('mouseup', { button: 0, target: elsewhere });
later?.();
equal(shown('yearsVal'), '50 years', 'Releasing away from the button still corrects the entry');
set('yearsNum', 0);
page.fire('mousedown', { button: 0, target: elsewhere });
leave('yearsNum');
equal(shown('yearsVal'), '1 year', 'Leaving a box by pressing anything else corrects it at once');
page.fire('mouseup', { button: 0, target: elsewhere });

// After Back, the browser refills the controls without telling the page, then sends pageshow.
{
  const back = openPage({ Chart });
  const text = id => back.elements.get(id).textContent;
  back.elements.get('contribNum').value = '30000';
  back.elements.get('yearsNum').value = '40';
  back.elements.get('incomeRate').value = '5';
  back.page.fire('pageshow');
  equal(text('contribVal'), '$30,000 per year', 'After Back, the results use the contribution in the box');
  equal(text('yearsVal'), '40 years', 'After Back, the results use the years in the box');
  equal(text('fv'), '$3,623,993', 'After Back, the fund matches the boxes');
  equal(text('summary').includes('$30,000/year'), true, 'After Back, the summary matches the boxes');
  back.currencies.USD.checked = false;
  back.currencies.GBP.checked = true;
  back.elements.get('contribNum').value = '343';
  back.page.fire('pageshow');
  equal(text('contribVal'), '£343 per year', 'After Back, the results use the chosen currency');
  equal(back.elements.get('contribErr').hidden, true, 'After Back, a pound amount is not judged by dollar limits');
}

// Without Chart.js (offline, or a network that blocks it) only the chart is missing.
{
  let offline;
  try { offline = openPage({}); } catch (error) { assert.fail(`Without Chart.js the page stops: ${error.message}`); }
  const text = id => offline.elements.get(id).textContent;
  equal(text('fv'), '$728,803', 'Without Chart.js, the results still show');
  offline.elements.get('saveA').fire('click');
  equal(text('clearNote'), 'Saved: Scenario A.', 'Without Chart.js, saving still works');
  equal(offline.elements.get('chartBox').hidden, true, 'Without Chart.js, the empty chart is hidden');
  equal(offline.elements.get('chartMissing').hidden, false, 'Without Chart.js, the page says so');
}

// Two distinct plans straddle the target but both convert to 281 pounds (#11).
currencies.USD.fire('change');
enterPlan(24550, 50, 4);
click('saveA');
enterPlan(24580, 50, 4);
click('saveB');
currencies.GBP.fire('change');
function checkOrigins() {
  const rows = elements.get('compareBody').innerHTML.split('</tr>');
  const parts = shown('summary').split('Scenario ');
  ['Original: $24,550/year, $24,987 per dependent (Good)',
   'Original: $24,580/year, $25,017 per dependent (Exceptional)'].forEach((note, i) => {
    equal(rows[i + 1].includes(note), true, 'Comparison preserves original plan ' + i);
    equal(parts[i + 1].includes(note), true, 'Submission preserves original plan ' + i);
  });
}
checkOrigins();
currencies.USD.fire('change');
equal(shown('summary').includes('Original:'), false, 'No duplicate details in original currency');
currencies.GBP.fire('change');
checkOrigins();

// Copying takes exactly the summary on the page. If the browser refuses, the button says so.
async function checkCopy() {
  let copied;
  let restoreLabel;
  context.navigator = { clipboard: { async writeText(text) { copied = text; } } };
  context.setTimeout = callback => { restoreLabel = callback; };
  await Promise.all(click('copy'));
  equal(copied, shown('summary'), 'Copying takes the whole summary');
  equal(shown('copy'), 'Copied.', 'The button confirms the copy');
  restoreLabel();
  equal(shown('copy'), 'Copy summary text', 'The button is ready to copy again');
  context.navigator.clipboard.writeText = async () => { throw new Error('Clipboard blocked'); };
  await Promise.all(click('copy'));
  equal(shown('copy'), 'Copy failed. Select the text below and copy it', 'A refused copy tells the student what to do');
}

for (const [ratio, expected] of [[0.9949, '99'], [0.995, 'over 99'], [0.99999, 'over 99'], [1, '100'], [1.0001, '100']]) {
  equal(runInContext(`targetPercent(${ratio})`, context), expected, 'Target display at ' + ratio);
}
for (const amount of [24999.99, 25000]) {
  const label = runInContext(`dependentIncome(CURRENCIES.USD.fmt, ${amount}, 25000)`, context);
  equal(label, amount < 25000 ? 'just under $25,000' : '$25,000', 'Dollar rounding at ' + amount);
}

checkCopy().then(() => console.log(`${checks} annuity model checks passed.`));
