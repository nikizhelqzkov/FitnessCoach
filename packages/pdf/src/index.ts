import type { ExerciseCard, Locale, Plan, PlanDay, SetStep, TimedStep, Workout } from '@fc/contracts';
import { localize } from '@fc/contracts';
import { renderFigure, toSvgString } from '@fc/figure';
import type { Translate } from '@fc/i18n';

export interface PdfContext {
  t: Translate;
  locale: Locale;
  exercise: (id: string) => ExerciseCard | undefined;
  issuedOn: string;
  weekdayOf: (date: string) => number;
  /** Shows the location kind, never the person's custom location name. */
  locationLabel: (locationId: string) => string;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c] as string);
}

const e = escapeHtml;

export function mmss(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const CSS = `
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: 'Noto Sans', Roboto, -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #000; font-size: 11pt; line-height: 1.35; margin: 0; }
h1 { font-size: 18pt; margin: 0 0 4pt; }
h2 { font-size: 14pt; margin: 14pt 0 6pt; border-bottom: 1.5pt solid #000; padding-bottom: 2pt; }
h3 { font-size: 12pt; margin: 10pt 0 4pt; }
.meta { font-size: 9pt; color: #333; margin-bottom: 8pt; }
.banner { border: 1.5pt dashed #000; padding: 4pt 8pt; font-weight: 700; margin: 6pt 0; }
table { width: 100%; border-collapse: collapse; margin: 4pt 0 8pt; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th, td { border: 0.75pt solid #000; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #eee; font-weight: 700; }
.box { display: inline-block; width: 11pt; height: 11pt; border: 1pt solid #000; }
.card { page-break-before: always; }
.ex { display: flex; gap: 8pt; border: 0.75pt solid #000; padding: 6pt; margin: 6pt 0; page-break-inside: avoid; }
.ex svg { flex: none; }
.ex .txt { flex: 1; }
.small { font-size: 9pt; }
.blank { display: inline-block; min-width: 46pt; border-bottom: 0.75pt solid #000; }
.calendar td { height: 34pt; font-size: 9pt; width: 14.28%; }
`;

function documentHtml(title: string, body: string, lang: Locale): string {
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

function exerciseIdsOf(workout: Workout | undefined): string[] {
  return [...new Set((workout?.steps ?? []).flatMap((s) => (s.exerciseId ? [s.exerciseId] : [])))];
}

function header(plan: Plan, ctx: PdfContext, days: readonly PlanDay[], subtitle: string): string {
  const drafts = days
    .flatMap((d) => exerciseIdsOf(d.workout))
    .some((id) => ctx.exercise(id)?.reviewStatus === 'draft');
  const banner = drafts ? `<div class="banner">${e(ctx.t('app.demoContent'))}</div>` : '';
  return `<h1>${e(ctx.t('pdf.title'))} · ${e(subtitle)}</h1>
<div class="meta">${e(ctx.t('pdf.generated', { date: ctx.issuedOn, revision: plan.revision, rules: plan.rulesVersion, catalog: plan.catalogVersion }))}</div>
${banner}`;
}

function dayLabel(date: string, ctx: PdfContext): string {
  const weekday = ctx.t(`weekdaysShort.${ctx.weekdayOf(date)}`);
  return `${weekday} ${date}`;
}

function workoutName(day: PlanDay, ctx: PdfContext): string {
  return day.template ? ctx.t(`templates.${day.template}`) : ctx.t('pdf.restDay');
}

function scheduleTable(days: readonly PlanDay[], ctx: PdfContext): string {
  const rows = days
    .map((d) => {
      if (d.kind === 'rest') {
        return `<tr><td>${e(dayLabel(d.date, ctx))}</td><td colspan="3">${e(ctx.t('pdf.restDay'))}</td><td><span class="box"></span></td></tr>`;
      }
      const where = d.locationId ? ctx.locationLabel(d.locationId) : '';
      return `<tr><td>${e(dayLabel(d.date, ctx))}</td><td>${e(workoutName(d, ctx))}</td><td>${e(ctx.t('common.minutes', { count: d.plannedMinutes ?? 0 }))}</td><td>${e(where)}</td><td><span class="box"></span></td></tr>`;
    })
    .join('');
  return `<table><thead><tr><th>${e(ctx.t('pdf.day'))}</th><th>${e(ctx.t('pdf.workout'))}</th><th>${e(ctx.t('pdf.duration'))}</th><th>${e(ctx.t('pdf.location'))}</th><th>${e(ctx.t('pdf.done'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function figure(card: ExerciseCard): string {
  return `${toSvgString(renderFigure(card.media, 0), undefined, 72)}${toSvgString(renderFigure(card.media, 1), undefined, 72)}`;
}

function exerciseBlock(card: ExerciseCard, ctx: PdfContext): string {
  const easier = card.easierId ? ctx.exercise(card.easierId) : undefined;
  const cues = card.cues.map((c) => `<li>${e(localize(c, ctx.locale))}</li>`).join('');
  const note = card.limitationNote ? `<div class="small"><em>${e(localize(card.limitationNote, ctx.locale))}</em></div>` : '';
  const alternative = easier ? `<div class="small">${e(ctx.t('pdf.alternative'))}: ${e(localize(easier.name, ctx.locale))}</div>` : '';
  return `<div class="ex">${figure(card)}<div class="txt"><strong>${e(localize(card.name, ctx.locale))}</strong>
<div class="small">${e(localize(card.description, ctx.locale))}</div><ul class="small">${cues}</ul>
${alternative}${note}</div></div>`;
}

function timedTimeline(steps: readonly TimedStep[], ctx: PdfContext): string {
  let acc = 0;
  const rows = steps
    .map((s) => {
      const from = acc;
      acc += s.durationMs;
      const card = s.exerciseId ? ctx.exercise(s.exerciseId) : undefined;
      const kindLabel = ctx.t(`stepKinds.${s.kind}`);
      const what = card ? localize(card.name, ctx.locale) : kindLabel;
      return `<tr><td>${mmss(from)}–${mmss(acc)}</td><td>${e(kindLabel)}</td><td>${e(what)}</td></tr>`;
    })
    .join('');
  return `<table><thead><tr><th>${e(ctx.t('pdf.time'))}</th><th></th><th>${e(ctx.t('pdf.action'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function strengthTable(sets: readonly SetStep[], ctx: PdfContext): string {
  const byExercise = new Map<string, SetStep[]>();
  for (const s of sets) byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);
  const rows = [...byExercise.entries()]
    .map(([id, list]) => {
      const card = ctx.exercise(id);
      const working = list.filter((s) => s.setType === 'working');
      const first = working[0] ?? list[0];
      if (!card || !first) return '';
      const easier = card.easierId ? ctx.exercise(card.easierId) : undefined;
      const perSide = first.perSide ? ` ${ctx.t('session.perSide')}` : '';
      const reps = `${working.length} × ${first.targetRepMin}–${first.targetRepMax}${perSide}`;
      const blanks = working.map(() => '<span class="blank"></span>').join(' ');
      const equipment = first.equipment ? ctx.t(`equipment.${first.equipment}`) : '–';
      const restRange = `${first.restRangeSec[0]}–${first.restRangeSec[1]}`;
      return `<tr><td>${e(localize(card.name, ctx.locale))}</td><td>${e(equipment)}</td><td>${e(reps)}</td><td>${e(ctx.t('common.seconds', { count: restRange }))}</td><td>${e(easier ? localize(easier.name, ctx.locale) : '–')}</td><td>${blanks}</td></tr>`;
    })
    .join('');
  return `<table><thead><tr><th>${e(ctx.t('pdf.exercise'))}</th><th>${e(ctx.t('pdf.equipment'))}</th><th>${e(ctx.t('pdf.setsReps'))}</th><th>${e(ctx.t('pdf.restHint'))}</th><th>${e(ctx.t('pdf.alternative'))}</th><th>${e(ctx.t('pdf.actual'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function stopRules(ctx: PdfContext): string {
  return `<h3>${e(ctx.t('pdf.stopRules'))}</h3><ul class="small"><li>${e(ctx.t('safety.stopRule'))}</li><li>${e(ctx.t('safety.emergency'))}</li></ul>`;
}

function workoutCard(day: PlanDay, ctx: PdfContext, newPage: boolean): string {
  const w = day.workout;
  if (!w) return '';
  const title = `<h2>${e(dayLabel(day.date, ctx))} · ${e(workoutName(day, ctx))} · ${e(ctx.t('common.minutes', { count: w.plannedMinutes }))}</h2>`;
  const timed = w.steps.filter((s): s is TimedStep => s.type === 'timed');
  const sets = w.steps.filter((s): s is SetStep => s.type === 'set');
  const intervals = w.intervals
    ? `<div>${e(ctx.t('pdf.rounds', { rounds: w.intervals.rounds, work: w.intervals.workSec, rest: w.intervals.restSec }))}</div>`
    : '';
  const body = w.mode === 'strength' ? strengthTable(sets, ctx) : timedTimeline(timed, ctx);
  const ids = exerciseIdsOf(w).filter((id) => ctx.exercise(id)?.kind === 'main');
  const cards = ids.map((id) => ctx.exercise(id)).filter((c): c is ExerciseCard => !!c).map((c) => exerciseBlock(c, ctx)).join('');
  return `<section class="${newPage ? 'card' : ''}">${title}${intervals}${body}${cards}${stopRules(ctx)}</section>`;
}

function effortTable(days: readonly PlanDay[], ctx: PdfContext): string {
  const rows = days
    .filter((d) => d.kind === 'training')
    .map((d) => `<tr><td>${e(dayLabel(d.date, ctx))}</td><td></td><td style="height:28pt"></td></tr>`)
    .join('');
  return `<section class="card"><h2>${e(ctx.t('pdf.effortTable'))}</h2><table><thead><tr><th>${e(ctx.t('pdf.day'))}</th><th>${e(ctx.t('pdf.effort'))}</th><th>${e(ctx.t('pdf.notes'))}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

export function renderWeekPdf(plan: Plan, fromDate: string, ctx: PdfContext): string {
  const start = plan.days.findIndex((d) => d.date === fromDate);
  const days = plan.days.slice(Math.max(0, start), Math.max(0, start) + 7);
  const week = days[0]?.week ?? 1;
  const body = `${header(plan, ctx, days, ctx.t('pdf.week', { n: week }))}${scheduleTable(days, ctx)}${days.map((d) => workoutCard(d, ctx, true)).join('')}${effortTable(days, ctx)}`;
  return documentHtml(ctx.t('pdf.title'), body, ctx.locale);
}

export function renderDayPdf(plan: Plan, date: string, ctx: PdfContext): string {
  const day = plan.days.find((d) => d.date === date);
  const days = day ? [day] : [];
  const body = `${header(plan, ctx, days, dayLabel(date, ctx))}${days.map((d) => workoutCard(d, ctx, false)).join('')}`;
  return documentHtml(ctx.t('pdf.title'), body, ctx.locale);
}

function calendarCell(d: PlanDay, ctx: PdfContext): string {
  const name = d.kind === 'training' ? workoutName(d, ctx) : '–';
  const minutes = d.plannedMinutes ? `<br>${e(ctx.t('common.minutes', { count: d.plannedMinutes }))}` : '';
  return `<td>${e(dayLabel(d.date, ctx))}<br><strong>${e(name)}</strong>${minutes} <span class="box"></span></td>`;
}

export function renderCalendarPdf(plan: Plan, ctx: PdfContext): string {
  const weeks = Array.from({ length: 8 }, (_, w) => plan.days.slice(w * 7, w * 7 + 7));
  const rows = weeks
    .map((days, w) => `<tr><th>${e(ctx.t('pdf.week', { n: w + 1 }))}</th>${days.map((d) => calendarCell(d, ctx)).join('')}</tr>`)
    .join('');
  const body = `${header(plan, ctx, plan.days, ctx.t('pdf.calendarTitle'))}<p class="small">${e(ctx.t('pdf.preliminary'))}</p><table class="calendar"><tbody>${rows}</tbody></table>`;
  return documentHtml(ctx.t('pdf.calendarTitle'), body, ctx.locale);
}
