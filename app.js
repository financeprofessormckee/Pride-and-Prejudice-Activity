const CURRENCIES = {
  USD: {
    fmt:          new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
    symbol:       '$',
    income:       175000,
    sliderMin:    17500,
    sliderMax:    35000,
    sliderStep:   500,
    sliderDefault:17500,
    label:        'inflation-adjusted',
  },
  GBP: {
    fmt:          new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }),
    symbol:       '£',
    income:       2000,
    sliderMin:    200,
    sliderMax:    400,
    sliderStep:   10,
    sliderDefault:200,
    label:        'historical (1813)',
  },
};

const DEFAULT_YEARS = 25;
const DEFAULT_RATE  = '4';
const YEARS_MIN = 1;
const YEARS_MAX = 50;

let activeCurrency = 'USD';
function cfg() { return CURRENCIES[activeCurrency]; }

// True in a real browser; false when the model tests load this file in Node.
const IN_BROWSER = typeof window !== 'undefined' && typeof document.querySelector === 'function';

/* ----------------------------- Analytics ---------------------------------- */

// Fire an anonymous, aggregate GoatCounter event. Never throws — analytics must
// not break the app, and it silently no-ops if the script is blocked/absent.
function trackEvent(path, title) {
  try {
    if (typeof window !== 'undefined' && window.goatcounter && typeof window.goatcounter.count === 'function') {
      // Every activity shares one GoatCounter site, so name this one.
      window.goatcounter.count({ path: 'pride/' + path, title, event: true });
    }
  } catch (e) {
    /* analytics must never break the app */
  }
}

// Fire a one-time "user adjusted the sliders" event so a real interaction is
// distinguishable from a bounce. Guarded so it only counts once per page load.
let interacted = false;
function trackFirstInteraction() {
  if (interacted) return;
  interacted = true;
  trackEvent('interact', 'First slider/input interaction');
}

const HOUSEHOLD   = 7;        // total household members
const DEPENDENTS  = 6;        // dependents after death

const els = {
  contrib:    document.getElementById('contrib'),
  contribNum: document.getElementById('contribNum'),
  contribUnit:document.getElementById('contribUnit'),
  contribRange:document.getElementById('contribRange'),
  contribErr: document.getElementById('contribErr'),
  years:      document.getElementById('years'),
  yearsNum:   document.getElementById('yearsNum'),
  yearsErr:   document.getElementById('yearsErr'),
  incomeRate: document.getElementById('incomeRate'),

  contribVal: document.getElementById('contribVal'),
  contribPct: document.getElementById('contribPct'),
  yearsVal:   document.getElementById('yearsVal'),
  peopleVal:  document.getElementById('peopleVal'),

  fv:              document.getElementById('fv'),
  contributed:     document.getElementById('contributed'),
  interest:        document.getElementById('interest'),
  incomePer:       document.getElementById('incomePer'),
  challengeResult: document.getElementById('challengeResult'),
  summary:         document.getElementById('summary'),
  copy:            document.getElementById('copy'),
  reset:           document.getElementById('reset'),

  saveA:         document.getElementById('saveA'),
  saveB:         document.getElementById('saveB'),
  clearSaved:    document.getElementById('clearSaved'),
  clearNote:     document.getElementById('clearNote'),
  compareStatus: document.getElementById('compareStatus'),
  compareBody:   document.getElementById('compareBody'),

  themeToggle:   document.getElementById('themeToggle'),

  incomeDisplay:  document.getElementById('incomeDisplay'),
  incomeFormula:  document.getElementById('incomeFormula'),

  chart:          document.getElementById('chart'),
  chartBox:       document.getElementById('chartBox'),
  chartMissing:   document.getElementById('chartMissing'),
};

/* ------------------------------- Model ------------------------------------ */

function futureValueAnnual(pmtAnnual, annualRate, years) {
  const r = annualRate;
  const n = years;
  if (r === 0) return pmtAnnual * n;
  // ordinary annuity: contributions at end of each year
  return pmtAnnual * ((Math.pow(1 + r, n) - 1) / r);
}

function balanceSeriesByYear(pmtAnnual, annualRate, years) {
  const r = annualRate;
  let bal = 0;
  const points = [];
  for (let y = 1; y <= years; y++) {
    // grow for the year then add contribution (ordinary annuity)
    bal = bal * (1 + r) + pmtAnnual;
    points.push({ year: y, bal });
  }
  return points;
}

// What it would take to reach 100% of the target, changing one input at a time.
// pmtNeeded: whole-unit annual contribution over the same number of years.
// yearsNeeded: whole years at the same contribution (Infinity if it never gets there).
function requirementsForTarget(pmtAnnual, annualRate, years, targetPerDependent) {
  const r = annualRate;
  const fundNeeded = targetPerDependent * DEPENDENTS / r;
  const annuityFactor = (Math.pow(1 + r, years) - 1) / r;
  const pmtNeeded = Math.ceil(fundNeeded / annuityFactor);
  const yearsNeeded = pmtAnnual > 0
    ? Math.ceil(Math.log(fundNeeded * r / pmtAnnual + 1) / Math.log(1 + r))
    : Infinity;
  return { fundNeeded, pmtNeeded, yearsNeeded };
}

// Never round an unmet target into apparent success.
function targetPercent(ratio) {
  const rounded = (ratio * 100).toFixed(0);
  return ratio < 1 && rounded === '100' ? 'over 99' : rounded;
}

function dependentIncome(fmt, amount, target) {
  const value = fmt.format(amount);
  return amount < target && value === fmt.format(target) ? 'just under ' + value : value;
}

function getChallengeTier(pctOfTarget, target) {
  const fmt = cfg().fmt;
  if (pctOfTarget >= 1.0) {
    return {
      cls: 'challenge-exceptional',
      label: 'Exceptional',
      message: `Each dependent receives ${dependentIncome(fmt, pctOfTarget * target, target)}/yr. As this matches or exceeds the current standard of living, Mr. Bennet has fully secured his family.`
    };
  } else if (pctOfTarget >= 0.75) {
    return {
      cls: 'challenge-good',
      label: 'Good',
      message: `Each dependent receives ${dependentIncome(fmt, pctOfTarget * target, target)}/yr. As this is close to the current standard of living, the family would need to make only modest sacrifices.`
    };
  } else if (pctOfTarget >= 0.50) {
    return {
      cls: 'challenge-modest',
      label: 'Modest',
      message: `Each dependent receives ${dependentIncome(fmt, pctOfTarget * target, target)}/yr. As this is significantly below the current standard of living, the family would face real hardship.`
    };
  } else {
    return {
      cls: 'challenge-insufficient',
      label: 'Insufficient',
      message: `Each dependent receives only ${dependentIncome(fmt, pctOfTarget * target, target)}/yr. As this is well below the current standard of living, it is the novel's feared outcome.`
    };
  }
}

// One sentence on what would close the gap, within the tool's own limits.
function shortfallMessage(pmt, rate, years, target) {
  const c = cfg();
  const fmt = c.fmt;
  const need = requirementsForTarget(pmt, rate, years, target);
  const options = [];
  if (need.pmtNeeded <= c.sliderMax) {
    options.push(`save ${fmt.format(need.pmtNeeded)} a year for ${years} ${years === 1 ? 'year' : 'years'} (${fmt.format(need.pmtNeeded - pmt)} more)`);
  }
  if (need.yearsNeeded <= YEARS_MAX) {
    options.push(`keep saving ${fmt.format(pmt)} a year for ${need.yearsNeeded} years (${need.yearsNeeded - years} more)`);
  }
  if (options.length === 0) {
    // Only happens at 4%: at 5%, saving the minimum for 47 years already reaches the target.
    const at5 = futureValueAnnual(pmt, 0.05, years) * 0.05 / DEPENDENTS / target;
    const pct = (at5 * 100).toFixed(0);
    const start = `To reach the target you would need a fund of ${fmt.format(need.fundNeeded)}. Within the tool's limits, neither a larger contribution nor more years is enough alone.`;
    return at5 >= 1
      ? `${start} The 5% rate alone is enough: it gets this plan to ${pct}% of the target.`
      : `${start} The 5% rate alone gets this plan to ${pct === '100' ? 'just under 100' : pct}% of the target, so you would also need to save more or for longer.`;
  }
  return `To reach the target: ${options.join(', or ')}.`;
}

// Every figure for one set of inputs, used by the results, the table and the summary.
function computeScenario(pmt, years, ratePct) {
  const c = cfg();
  const rate = ratePct / 100;
  const target = c.income / HOUSEHOLD;
  const fv = futureValueAnnual(pmt, rate, years);
  const contributed = pmt * years;
  const incomePer = fv * rate / DEPENDENTS;   // perpetuity-style: interest only
  const pctOfTarget = incomePer / target;
  return {
    currency: activeCurrency,
    pmt, years, ratePct, rate, target, fv, contributed,
    interest: fv - contributed,
    incomePer, pctOfTarget,
    tier: getChallengeTier(pctOfTarget, target),
    series: balanceSeriesByYear(pmt, rate, years),
  };
}

/* ------------------------------- Inputs ----------------------------------- */

// A typed contribution can be any whole amount; the slider only shows the nearest step.
// null means "use the slider's value".
let typedContrib = null;

function currentContribution() {
  return typedContrib !== null ? typedContrib : Number(els.contrib.value);
}

// A contribution remembers the currency and amount it was first set in, so converting
// it to pounds and back returns the same dollars instead of a rounded figure.
let contribOrigin = null;

// The same share of income in the active currency, as a whole amount like any other entry.
function convertContribution(origin) {
  if (origin.currency === activeCurrency) return origin.pmt;
  return Math.round(origin.pmt / CURRENCIES[origin.currency].income * cfg().income);
}

// The remembered amount applies only while the contribution is still what it converts to.
function currentOrigin() {
  const pmt = currentContribution();
  if (!contribOrigin || convertContribution(contribOrigin) !== pmt) {
    contribOrigin = { currency: activeCurrency, pmt };
  }
  return contribOrigin;
}

/* ---------------------------- Saved scenarios ----------------------------- */

const saved = { A: null, B: null };

/* -------------------------------- Chart ----------------------------------- */

const SERIES_STYLE = {
  // A lower order is drawn later, so saved lines sit on top of the current one.
  live: { label: 'Current settings', dash: [],     width: 3, order: 1 },
  A:    { label: 'Scenario A',       dash: [8, 5], width: 3, order: 0, endPoint: 'circle' },
  B:    { label: 'Scenario B',       dash: [2, 4], width: 3, order: 0, endPoint: 'rectRot' },
};

function themeColor(name, fallback) {
  if (!IN_BROWSER) return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

let chart = null;   // stays null if Chart.js could not load; everything else still works
function initChart() {
  if (typeof Chart === 'undefined') {
    els.chartBox.hidden = true;
    els.chartMissing.hidden = false;
    return;
  }
  const ctx = document.getElementById('chart');
  const ds = (key) => ({
    label: SERIES_STYLE[key].label,
    data: [],
    borderWidth: SERIES_STYLE[key].width,
    borderDash: SERIES_STYLE[key].dash,
    order: SERIES_STYLE[key].order,
    // Mark only the last year of a saved line.
    pointStyle: SERIES_STYLE[key].endPoint,
    pointRadius: (p) => (SERIES_STYLE[key].endPoint && p.dataIndex === p.dataset.data.length - 1 ? 6 : 0),
    clip: 8,                     // room for a marker at the edge of the plot
    tension: 0.2,
  });
  chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [ds('live'), ds('A'), ds('B')]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,  // .chart-box sets the height
      animation: false,          // redraw instantly while a slider moves
      plugins: {
        title: {
          display: true,
          text: 'Accumulated Fund Balance by Year',
          font: { size: 14 }
        },
        legend: {
          labels: {
            // Hide the legend entry of a scenario that has not been saved.
            filter: (item, data) => data.datasets[item.datasetIndex].data.length > 0,
            sort: (a, b) => a.datasetIndex - b.datasetIndex,
            usePointStyle: false,
          }
        }
      },
      scales: {
        x: { ticks: {}, grid: {} },
        y: { ticks: { callback: (v) => cfg().fmt.format(v) }, grid: {} }
      }
    }
  });
  applyChartTheme();
}

// Chart colors come from the same CSS custom properties as the page, so both themes match.
function applyChartTheme() {
  if (!IN_BROWSER || !chart || !chart.options || !chart.options.scales) return;
  const ink  = themeColor('--ink', '#2c2416');
  const dim  = themeColor('--ink-dim', '#5a4a30');
  const grid = themeColor('--chart-grid', 'rgba(0,0,0,0.1)');
  const colors = {
    live: themeColor('--series-live', '#2d5a3d'),
    A:    themeColor('--series-a', '#8b2020'),
    B:    themeColor('--series-b', '#1f4e8c'),
  };
  ['live', 'A', 'B'].forEach((key, i) => {
    chart.data.datasets[i].borderColor = colors[key];
    chart.data.datasets[i].backgroundColor = colors[key];
  });
  chart.options.plugins.title.color = ink;
  chart.options.plugins.legend.labels.color = ink;
  // Set leaf values only: Chart.js wraps options in proxies that break if a branch is replaced.
  ['x', 'y'].forEach(axis => {
    chart.options.scales[axis].ticks.color = dim;
    chart.options.scales[axis].grid.color = grid;
  });
  chart.update('none');
}

/* -------------------------------- Render ---------------------------------- */

function formatRate(ratePct) { return ratePct.toFixed(1) + '%'; }

function sameInputs(a, b) {
  return a.currency === b.currency && a.pmt === b.pmt &&
    a.years === b.years && a.ratePct === b.ratePct;
}

function scenarioSummary(title, s) {
  const fmt = CURRENCIES[s.currency].fmt;
  const income = CURRENCIES[s.currency].income;
  return `${title}
Inputs:
- Contribution: ${fmt.format(s.pmt)}/year (${((s.pmt / income) * 100).toFixed(1)}% of income)
- Years: ${s.years}
- Interest rate: ${formatRate(s.ratePct)}
- Dependents: ${DEPENDENTS}

Outputs:
- Accumulated fund: ${fmt.format(s.fv)}
- You contributed: ${fmt.format(s.contributed)}
- Earned from interest: ${fmt.format(s.interest)}
- Annual income per dependent: ${dependentIncome(fmt, s.incomePer, s.target)} (${targetPercent(s.pctOfTarget)}% of ${fmt.format(s.target)} target)
- Challenge result: ${s.tier.label}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

function compareRow(name, s, isCurrent, note = '') {
  const fmt = CURRENCIES[s.currency].fmt;
  const cells = [
    fmt.format(s.pmt), String(s.years), formatRate(s.ratePct),
    fmt.format(s.fv), fmt.format(s.contributed), fmt.format(s.interest),
    dependentIncome(fmt, s.incomePer, s.target),
    `${s.tier.label} (${targetPercent(s.pctOfTarget)}%)`,
  ];
  return `<tr${isCurrent ? ' class="is-current"' : ''}><th scope="row">${escapeHtml(name)}${note ? '<span class="original-result">' + escapeHtml(note) + '</span>' : ''}</th>` +
    cells.map(c => `<td>${escapeHtml(c)}</td>`).join('') + '</tr>';
}

// Whole-unit conversion can make two different saved plans look identical.
function originalResult(s) {
  const { currency, pmt } = s.origin;
  const { fmt, income } = CURRENCIES[currency];
  const target = income / HOUSEHOLD;
  const per = futureValueAnnual(pmt, s.rate, s.years) * s.rate / DEPENDENTS;
  const tier = getChallengeTier(per / target, target);
  return 'Original: ' + fmt.format(pmt) + '/year, ' +
    dependentIncome(fmt, per, target) + ' per dependent (' + tier.label + ')';
}

function render() {
  const c      = cfg();
  const income = c.income;
  const target = income / HOUSEHOLD;
  const fmt    = c.fmt;

  // Update dynamic assumption-card text
  els.incomeDisplay.textContent = fmt.format(income) + ` (${c.label})`;
  els.incomeFormula.textContent = fmt.format(income);
  document.querySelectorAll('.target-display').forEach(el => {
    el.textContent = fmt.format(target);
  });

  const pmt       = currentContribution();
  const years     = Number(els.years.value);
  const ratePct   = Number(els.incomeRate.value);
  const s         = computeScenario(pmt, years, ratePct);

  els.contribVal.textContent = fmt.format(pmt) + " per year";
  els.contribPct.textContent = "(" + ((pmt / income) * 100).toFixed(1) + "% of income)";
  els.yearsVal.textContent   = years + (years === 1 ? " year" : " years");
  els.peopleVal.textContent  = DEPENDENTS;
  els.contribRange.textContent = `Type any whole amount between ${fmt.format(c.sliderMin)} and ${fmt.format(c.sliderMax)}.`;
  els.contribUnit.textContent  = c.symbol;

  // Announce human-readable slider values to assistive tech (WCAG 1.3.1 / 4.1.2).
  els.contrib.setAttribute('aria-valuetext',
    `${fmt.format(pmt)} per year (${((pmt / income) * 100).toFixed(1)}% of income)`);
  els.years.setAttribute('aria-valuetext', els.yearsVal.textContent);

  els.fv.textContent          = fmt.format(s.fv);
  els.contributed.textContent = fmt.format(s.contributed);
  els.interest.textContent    = fmt.format(s.interest) +
    (s.fv > 0 ? ` (${((s.interest / s.fv) * 100).toFixed(0)}% of the fund)` : '');
  els.incomePer.textContent   = dependentIncome(fmt, s.incomePer, s.target) + " / year";

  // Challenge tier, plus what it would take to reach the target
  const tier = s.tier;
  els.challengeResult.className = 'challenge-box ' + tier.cls;
  els.challengeResult.innerHTML =
    `<strong>${tier.label}</strong> (${targetPercent(s.pctOfTarget)}% of target): ${tier.message}` +
    (s.pctOfTarget < 1
      ? `<span class="shortfall">${escapeHtml(shortfallMessage(pmt, s.rate, years, target))}</span>`
      : '');

  // Chart: the live line plus any saved scenarios
  const lines = [s, saved.A, saved.B];
  if (chart) {
    const maxYears = Math.max(...lines.map(l => (l ? l.years : 0)));
    chart.data.labels = Array.from({ length: maxYears }, (_, i) => `Year ${i + 1}`);
    lines.forEach((l, i) => { chart.data.datasets[i].data = l ? l.series.map(p => p.bal) : []; });
    chart.update('none');
  }

  // Text alternative for the canvas chart (WCAG 1.1.1 / 1.3.1).
  const startBal = s.series.length ? s.series[0].bal : 0;
  const endBal   = s.series.length ? s.series[s.series.length - 1].bal : 0;
  let alt = `Line chart: accumulated fund balance over ${years} ` +
    `${years === 1 ? 'year' : 'years'} at ${(s.rate * 100).toFixed(0)}% growth, ` +
    `rising from ${fmt.format(startBal)} after year 1 to ${fmt.format(endBal)} in the final year.`;
  ['A', 'B'].forEach(k => {
    if (saved[k]) alt += ` Scenario ${k} (dashed): ${saved[k].years} years at ${saved[k].ratePct}%, ending at ${fmt.format(saved[k].fv)}.`;
  });
  els.chart.setAttribute('aria-label', alt);

  // Comparison table
  const { A, B } = saved;
  const collision = A && B && sameInputs(A, B) &&
    (A.origin.currency !== B.origin.currency || A.origin.pmt !== B.origin.pmt);
  const note = k => collision ? originalResult(saved[k]) : '';
  let rows = compareRow('Current settings', s, true);
  ['A', 'B'].forEach(k => { if (saved[k]) rows += compareRow(`Scenario ${k}`, saved[k], false, note(k)); });
  els.compareBody.innerHTML = rows;

  // Summary text: the assignment asks for two scenarios. With A and B saved, send just
  // those; otherwise add the current settings unless they repeat a saved scenario.
  const savedKeys = ['A', 'B'].filter(k => saved[k]);
  const parts = savedKeys.map(k => scenarioSummary(`Scenario ${k}`, saved[k]) +
    (collision ? '\n- ' + note(k) : ''));
  if (savedKeys.length < 2 && !savedKeys.some(k => sameInputs(saved[k], s))) {
    parts.push(scenarioSummary('Current settings', s));
  }
  els.summary.textContent = parts.join('\n\n');
  savePlan();
}

/* -------------------------- Surviving a refresh --------------------------- */

// The current settings and saved scenarios stay in this tab's sessionStorage, so a
// refresh keeps them and closing the tab clears them. Only inputs are stored; every
// result is worked out again. Each contribution keeps the currency it was set in.
const PLAN_KEY = 'pp-plan-v1';
let planReady = false;   // don't overwrite a saved plan before it has been restored

function planInputs(s) {
  return s && { origin: s.origin, years: s.years, ratePct: s.ratePct };
}

function savePlan() {
  if (!IN_BROWSER || !planReady) return;
  const current = { origin: currentOrigin(), years: Number(els.years.value), ratePct: Number(els.incomeRate.value) };
  try {
    sessionStorage.setItem(PLAN_KEY, JSON.stringify(
      { currency: activeCurrency, current, A: planInputs(saved.A), B: planInputs(saved.B) }));
  } catch (e) { /* storage blocked: the page still works, but a refresh starts over */ }
}

function usablePlan(p) {
  const limits = Object.hasOwn(CURRENCIES, p.origin.currency) && CURRENCIES[p.origin.currency];
  return limits && Number.isInteger(p.origin.pmt) &&
    p.origin.pmt >= limits.sliderMin && p.origin.pmt <= limits.sliderMax &&
    Number.isInteger(p.years) && p.years >= YEARS_MIN && p.years <= YEARS_MAX &&
    Array.from(els.incomeRate.options).some(o => Number(o.value) === p.ratePct);
}

function restorePlan() {
  planReady = true;
  if (!IN_BROWSER) return;
  let plan = null;
  try {
    plan = JSON.parse(sessionStorage.getItem(PLAN_KEY));
    if (!plan || !Object.hasOwn(CURRENCIES, plan.currency) ||
        ![plan.current, plan.A, plan.B].every((p, i) => (i > 0 && p === null) || usablePlan(p))) return;
  } catch (e) { return; }
  setCurrencyLimits(plan.currency);
  document.querySelectorAll('input[name="currency"]').forEach(r => { r.checked = r.value === plan.currency; });
  contribOrigin = plan.current.origin;
  typedContrib = convertContribution(contribOrigin);
  els.contrib.value = typedContrib;
  els.years.value = plan.current.years;
  els.incomeRate.value = plan.current.ratePct;
  ['A', 'B'].forEach(k => {
    const p = plan[k];
    if (!p) return;
    saved[k] = computeScenario(convertContribution(p.origin), p.years, p.ratePct);
    saved[k].origin = p.origin;
  });
  setSavedStatus();
  syncNumberBoxes();
  // The counter loads separately, so wait for it.
  if (saved.A || saved.B) {
    window.addEventListener('load', () => trackEvent('resume', 'Returned to saved scenarios after a refresh'));
  }
}

/* ------------------------------- Actions ---------------------------------- */

function syncLimits() {
  if (!els.contribNum) return;
  els.contribNum.min = String(cfg().sliderMin);
  els.contribNum.max = String(cfg().sliderMax);
}

function syncNumberBoxes() {
  if (els.contribNum) els.contribNum.value = String(currentContribution());
  syncLimits();
  if (els.yearsNum) els.yearsNum.value = String(els.years.value);
}

function showError(el, message) {
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
  // Mark the matching number box invalid too (WCAG 3.3.1).
  const input = el === els.contribErr ? els.contribNum : el === els.yearsErr ? els.yearsNum : null;
  if (input && input.setAttribute) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  // The contribution error already states the range, so hide the range hint while it shows.
  if (el === els.contribErr && els.contribRange) els.contribRange.hidden = !!message;
}

function setSavedStatus(message) {
  const any = !!(saved.A || saved.B);
  els.clearSaved.disabled = !any;
  els.clearNote.textContent = any
    ? `Saved: ${['A', 'B'].filter(k => saved[k]).map(k => 'Scenario ' + k).join(' and ')}.`
    : 'Nothing saved yet.';
  if (message) els.compareStatus.textContent = message;
}

function saveScenario(key) {
  saved[key] = computeScenario(currentContribution(), Number(els.years.value), Number(els.incomeRate.value));
  saved[key].origin = currentOrigin();
  setSavedStatus(`Saved the current settings as Scenario ${key}.`);
  trackEvent('save-scenario-' + key, 'Saved a comparison scenario');
  render();
}

function clearSaved(message) {
  saved.A = null;
  saved.B = null;
  setSavedStatus(message);
  render();
}

function setCurrencyLimits(newCurrency) {
  activeCurrency = newCurrency;
  const c = cfg();
  els.contrib.min   = c.sliderMin;
  els.contrib.max   = c.sliderMax;
  els.contrib.step  = c.sliderStep;
}

// Convert the current settings and both saved plans at the same share of income.
function switchCurrency(newCurrency) {
  const origin = currentOrigin();
  setCurrencyLimits(newCurrency);
  typedContrib = convertContribution(origin);
  els.contrib.value = typedContrib;       // slider shows the nearest step
  showError(els.contribErr, '');
  ['A', 'B'].forEach(k => {
    const s = saved[k];
    if (!s) return;
    saved[k] = computeScenario(convertContribution(s.origin), s.years, s.ratePct);
    saved[k].origin = s.origin;
  });
  setSavedStatus(`${saved.A || saved.B ? 'Current settings and saved scenarios' : 'Current settings'} ` +
    `converted to ${newCurrency === 'GBP' ? 'pounds' : 'dollars'} at the same share of income.`);
  syncNumberBoxes();
  render();
}

function resetToDefaults() {
  const c = cfg();
  typedContrib = null;
  els.contrib.value = c.sliderDefault;
  els.years.value = DEFAULT_YEARS;
  els.incomeRate.value = DEFAULT_RATE;
  showError(els.contribErr, '');
  showError(els.yearsErr, '');
  syncNumberBoxes();
  render();
  els.compareStatus.textContent = 'Settings reset to the defaults.';
}

/* ---------------------------------- Theme --------------------------------- */

function setTheme(theme, remember) {
  if (!IN_BROWSER) return;
  document.documentElement.setAttribute('data-theme', theme);
  els.themeToggle.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
  if (remember) {
    try { localStorage.setItem('pp-theme', theme); } catch (e) { /* storage blocked */ }
  }
  applyChartTheme();
}

function initTheme() {
  if (!IN_BROWSER) return;
  setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', false);
  els.themeToggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    setTheme(next, true);
    trackEvent('theme-' + next, 'Switched color theme');
  });
  // Follow the device setting until the student picks a theme here.
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = (e) => {
      let stored = null;
      try { stored = localStorage.getItem('pp-theme'); } catch (err) { /* ignore */ }
      if (!stored) setTheme(e.matches ? 'dark' : 'light', false);
    };
    if (mq.addEventListener) mq.addEventListener('change', follow);
  }
}

/* --------------------------------- Wiring --------------------------------- */

// Leaving a number box can add a line of error text and move the page. If that happens
// between pressing and releasing a button, the browser drops the click. So while a button
// is held down, wait for its click (which this runs just ahead of) before updating.
let pressing = false;
let pendingEntries = [];
function finishPress() {
  pressing = false;
  const entries = pendingEntries;
  pendingEntries = [];
  entries.forEach(apply => apply());
}
function onLeavingBox(apply) {
  if (pressing) pendingEntries.push(apply);
  else apply();
}
function wirePress() {
  if (typeof window === 'undefined' || !window.addEventListener) return;
  window.addEventListener('mousedown', (e) => {
    finishPress();
    pressing = e.button === 0 && !!e.target.closest && !!e.target.closest('button, summary, label');
  }, true);
  window.addEventListener('click', finishPress, true);
  // Released somewhere else, so no click will come.
  window.addEventListener('mouseup', () => setTimeout(finishPress, 0), true);
}

// Set by wire(): read a number box; true also corrects an entry outside the limits.
let readContrib = () => {};
let readYears = () => {};

// Browsers can refill the controls after the page has drawn (Back, a restored tab).
// Take the plan from what the controls now show.
function readControls() {
  const picked = Array.from(document.querySelectorAll('input[name="currency"]')).find(r => r.checked);
  if (picked && picked.value !== activeCurrency) {
    setCurrencyLimits(picked.value);
    typedContrib = cfg().sliderDefault;   // used only if the box below is blank
  }
  // Leave a box alone while the student is typing in it.
  if (document.activeElement !== els.contribNum) readContrib(true);
  if (document.activeElement !== els.yearsNum) readYears(true);
  if (Number(els.contrib.value) === typedContrib) typedContrib = null;
  syncLimits();
  render();
}

function wire() {
  wirePress();
  function useSliderContribution() {
    typedContrib = null;
    showError(els.contribErr, '');
    syncNumberBoxes();
    render();
  }
  els.contrib.addEventListener('input', useSliderContribution);
  els.contrib.addEventListener('keydown', e => {
    // A rounded thumb already at the requested stop won't fire native input.
    const slider = els.contrib;
    if (typedContrib !== null &&
        ((e.key === 'Home' && slider.value === slider.min) ||
         (e.key === 'End' && slider.value === slider.max))) {
      useSliderContribution();
    }
  });
  els.years.addEventListener('input', () => {
    showError(els.yearsErr, '');
    syncNumberBoxes();
    render();
  });
  els.incomeRate.addEventListener('input', render);
  els.incomeRate.addEventListener('change', render);
  [els.contrib, els.years, els.incomeRate, els.contribNum, els.yearsNum].forEach(el => {
    if (el) el.addEventListener('input', trackFirstInteraction);
  });

  // Typed contribution: apply while typing when it is in range; fix it up on leaving the box.
  if (els.contribNum) {
    readContrib = (commit) => {
      const c = cfg();
      const raw = els.contribNum.value.trim();
      const v = Math.round(Number(raw));
      const fmt = c.fmt;
      if (raw === '' || !Number.isFinite(v) || v < c.sliderMin || v > c.sliderMax) {
        const msg = `Enter a whole amount between ${fmt.format(c.sliderMin)} and ${fmt.format(c.sliderMax)}.`;
        if (!commit) { showError(els.contribErr, msg); return; }
        const clamped = !Number.isFinite(v) || raw === '' ? currentContribution()
          : Math.min(c.sliderMax, Math.max(c.sliderMin, v));
        showError(els.contribErr, `${msg} Using ${fmt.format(clamped)}.`);
        typedContrib = clamped;
      } else {
        showError(els.contribErr, '');
        typedContrib = v;
      }
      els.contrib.value = typedContrib;     // slider shows the nearest step
      if (commit) els.contribNum.value = String(typedContrib);
      render();
    };
    els.contribNum.addEventListener('input', () => readContrib(false));
    els.contribNum.addEventListener('change', () => onLeavingBox(() => readContrib(true)));
  }

  if (els.yearsNum) {
    readYears = (commit) => {
      const raw = els.yearsNum.value.trim();
      const v = Math.round(Number(raw));
      const msg = `Enter a whole number of years between ${YEARS_MIN} and ${YEARS_MAX}.`;
      if (raw === '' || !Number.isFinite(v) || v < YEARS_MIN || v > YEARS_MAX) {
        if (!commit) { showError(els.yearsErr, msg); return; }
        const clamped = !Number.isFinite(v) || raw === '' ? Number(els.years.value)
          : Math.min(YEARS_MAX, Math.max(YEARS_MIN, v));
        showError(els.yearsErr, `${msg} Using ${clamped}.`);
        els.years.value = clamped;
      } else {
        showError(els.yearsErr, '');
        els.years.value = v;
      }
      if (commit) els.yearsNum.value = String(els.years.value);
      render();
    };
    els.yearsNum.addEventListener('input', () => readYears(false));
    els.yearsNum.addEventListener('change', () => onLeavingBox(() => readYears(true)));
  }

  document.querySelectorAll('input[name="currency"]').forEach(radio => {
    radio.addEventListener('change', e => {
      switchCurrency(e.target.value);
      trackEvent('currency-' + e.target.value, 'Switched display currency');
    });
  });

  if (els.reset) els.reset.addEventListener('click', resetToDefaults);
  if (els.saveA) els.saveA.addEventListener('click', () => saveScenario('A'));
  if (els.saveB) els.saveB.addEventListener('click', () => saveScenario('B'));
  if (els.clearSaved) els.clearSaved.addEventListener('click', () => clearSaved('Saved scenarios cleared.'));

  els.copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.summary.textContent);
      els.copy.textContent = 'Copied.';
      trackEvent('copy-summary', 'Copied results summary');
    } catch (e) {
      // Clipboard API can be blocked (permissions, insecure context) — tell the user.
      els.copy.textContent = 'Copy failed. Select the text below and copy it';
    }
    setTimeout(() => { els.copy.textContent = 'Copy summary text'; }, 2500);
  });
}

initChart();
wire();
initTheme();
restorePlan();
readControls();   // some browsers refill the controls before this script runs
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pageshow', readControls);
}
