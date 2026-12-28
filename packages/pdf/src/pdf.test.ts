import type { Plan } from '@fc/contracts';
import { CATALOG, getExercise } from '@fc/content';
import { createTranslator } from '@fc/i18n';
import { generatePlan, isoWeekday } from '@fc/planner';
import { GYM, HOME_BARE, PLAN_ID, day, makeProfile } from '@fc/planner/src/test-fixtures';
import { describe, expect, it } from 'vitest';
import { escapeHtml, mmss, renderCalendarPdf, renderDayPdf, renderWeekPdf, type PdfContext } from './index';

const ctx: PdfContext = {
  t: createTranslator('bg'),
  locale: 'bg',
  exercise: getExercise,
  issuedOn: '2027-01-04',
  weekdayOf: isoWeekday,
  locationLabel: (id) => (id === 'gym' ? 'В залата' : 'У дома'),
};

function plan(): Plan {
  const res = generatePlan({
    profile: makeProfile({
      trainingStyle: 'mixed',
      locations: [GYM, { ...HOME_BARE, name: '<script>alert(1)</script>' }],
      schedule: [day(1, 'home', 15), day(3, 'gym', 45)],
    }),
    catalog: CATALOG,
    startDate: '2027-01-04',
    seed: 'pdf',
    planId: PLAN_ID,
    createdAtUtc: '2027-01-04T08:00:00.000Z',
  });
  if (res.status !== 'ok') throw new Error(res.status);
  return res.plan;
}

describe('PDF HTML', () => {
  it('escapes HTML and formats time', () => {
    expect(escapeHtml('<b>"x"&\'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;');
    expect(mmss(900_000)).toBe('15:00');
    expect(mmss(125_000)).toBe('02:05');
  });

  it('week PDF: A4, Cyrillic, schedule, interval timeline to 15:00, strength sets with blanks, demo banner only for drafts', () => {
    const html = renderWeekPdf(plan(), '2027-01-04', ctx);
    expect(html).toContain('size: A4');
    expect(html).toContain('<html lang="bg">');
    expect(html).toContain('Седмица 1');
    expect(html).toContain('14:00–15:00');
    expect(html).toContain('Серии × повторения');
    expect(html).toContain('class="blank"');
    expect(html).not.toContain('Демонстрационно съдържание');
    const draftCtx: PdfContext = {
      ...ctx,
      exercise: (id) => {
        const c = getExercise(id);
        return c && { ...c, reviewStatus: 'draft' };
      },
    };
    expect(renderWeekPdf(plan(), '2027-01-04', draftCtx)).toContain('Демонстрационно съдържание');
    expect(html).toContain('Правила за спиране');
    expect(html).not.toMatch(/undefined|NaN/);
  });

  it('never prints custom location names, weight or restrictions', () => {
    const html = renderWeekPdf(plan(), '2027-01-04', ctx);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('alert(1)');
    expect(html).not.toMatch(/тегло|kg ограничения/i);
  });

  it('day and 8-week calendar render', () => {
    const p = plan();
    const dayHtml = renderDayPdf(p, '2027-01-04', ctx);
    expect(dayHtml).toContain('Пн 2027-01-04');
    const cal = renderCalendarPdf(p, ctx);
    expect(cal).toContain('Седмица 8');
    expect(cal).toContain('Предварителен');
    expect((cal.match(/class="box"/g) ?? []).length).toBe(56);
  });

  it('is deterministic for the same plan snapshot', () => {
    const p = plan();
    expect(renderWeekPdf(p, '2027-01-04', ctx)).toBe(renderWeekPdf(structuredClone(p), '2027-01-04', ctx));
  });
});
