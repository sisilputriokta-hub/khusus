import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMetaResults } from './metaResults';

test('prefers Meta objective-based actions_results over unrelated action types', () => {
  assert.equal(
    normalizeMetaResults(
      [{ action_type: 'lead', value: '7' }],
      [
        { action_type: 'purchase', value: '23' },
        { action_type: 'lead', value: '9' },
      ],
      { objective: 'OUTCOME_LEADS' }
    ),
    7
  );
});

test('selects fallback actions by the ad set optimization goal', () => {
  assert.equal(
    normalizeMetaResults(
      undefined,
      [
        { action_type: 'purchase', value: '14' },
        { action_type: 'link_click', value: '31' },
      ],
      { optimizationGoal: 'LINK_CLICKS' }
    ),
    31
  );
});

test('uses the promoted custom event before the campaign objective fallback', () => {
  assert.equal(
    normalizeMetaResults(
      undefined,
      [
        { action_type: 'offsite_conversion.fb_pixel_purchase', value: '18' },
        { action_type: 'offsite_conversion.fb_pixel_lead', value: '6' },
      ],
      {
        objective: 'OUTCOME_SALES',
        promotedObject: { custom_event_type: 'LEAD' },
      }
    ),
    6
  );
});

test('uses reach for reach-optimized campaigns when action stats are unavailable', () => {
  assert.equal(
    normalizeMetaResults(undefined, [], {
      optimizationGoal: 'REACH',
      reach: 1234,
      impressions: 2000,
    }),
    1234
  );
});

test('ignores malformed Meta action values', () => {
  assert.equal(
    normalizeMetaResults(
      [{ action_type: 'purchase', value: 'not-a-number' }],
      [{ action_type: 'purchase', value: '12' }],
      { objective: 'OUTCOME_SALES' }
    ),
    12
  );
});
