import { describe, expect, it, vi } from 'vitest';
import type { RetentionApi } from '../src/retention/retention-service';
import { SurveyFlow } from '../src/retention/survey-flow';
import type { SurveyAnswer } from '../src/types';

function api(answer: Partial<SurveyAnswer> | Error = { next: 'thanks', feedbackId: 'f1' }): RetentionApi & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    pending: vi.fn(async () => null),
    open: vi.fn(async (id: string) => (calls.push(`open:${id}`), ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'] as const).slice()),
    answer: vi.fn(async (id: string, reason: string, text?: string) => {
      calls.push(`answer:${id}:${reason}:${text ?? ''}`);
      if (answer instanceof Error) throw answer;
      return { next: 'thanks', feedbackId: null, ...answer } as SurveyAnswer;
    }),
  };
}

const survey = { id: 's1', reasons: [] };

describe('SurveyFlow', () => {
  it('opens once, requires a reason, and only sends text for "other"', async () => {
    const a = api();
    const flow = new SurveyFlow(a, survey);
    expect(flow.reasons).toEqual(['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other']);
    await Promise.all([flow.open(), flow.open()]);
    expect(a.calls).toEqual(['open:s1']);
    expect(flow.canSubmit).toBe(false);
    expect(await flow.submit()).toBe('question');
    flow.select('not_using');
    flow.setText('ignored');
    await flow.submit();
    expect(a.calls[1]).toBe('answer:s1:not_using:');
    const other = new SurveyFlow(a, survey);
    other.select('other');
    other.setText('çok karmaşık');
    await other.submit();
    expect(a.calls[a.calls.length - 1]).toBe('answer:s1:other:çok karmaşık');
  });

  it.each([
    [{ next: 'bug_report' }, 'bug_report'],
    [{ next: 'feature_request' }, 'feature_request'],
    [{ next: 'thanks' }, 'thanks'],
  ] as const)('branches on next=%o', async (answer, step) => {
    const flow = new SurveyFlow(api(answer as Partial<SurveyAnswer>), survey);
    flow.select('too_expensive');
    expect(await flow.submit()).toBe(step);
  });

  it('goes to error on failure and can retry; finish ends at thanks', async () => {
    const a = api(new Error('boom'));
    const flow = new SurveyFlow(a, survey);
    const steps: string[] = [];
    flow.onChange(() => steps.push(flow.step));
    flow.select('technical_issue');
    await flow.submit();
    expect(flow.step).toBe('error');
    expect(flow.canSubmit).toBe(true);
    (a.answer as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ next: 'bug_report', feedbackId: 'f' });
    await flow.submit();
    expect(steps).toEqual(['question', 'submitting', 'error', 'submitting', 'bug_report']);
    flow.select('other');
    expect(flow.reason).toBe('technical_issue');
    flow.finish();
    expect(flow.step).toBe('thanks');
  });
});
