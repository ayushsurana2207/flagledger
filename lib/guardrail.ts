import { getState } from './config.ts';
import type { Flag, FlagRef } from './flags.ts';
import { admin, asList } from './flagsmith.ts';
import { db } from './ledger.ts';

// One project-level segment per cohort (plan = <cohort>); each flag gets its own override on it.
export const segmentName = (cohort: string) => (cohort === 'free' ? 'free_tier_cost_guardrail' : `cost_guardrail_plan_${cohort}`);
const isGuardrailSegment = (name: string) => name === 'free_tier_cost_guardrail' || name.startsWith('cost_guardrail_plan_');
export const cohortOf = (segment: string) => (segment === 'free_tier_cost_guardrail' ? 'free' : segment.replace('cost_guardrail_plan_', ''));
export type Fix = { kind: 'quota'; quota: number } | { kind: 'pin' };

export const fixValue = (fix: Fix, model: Flag) => {
  if (fix.kind === 'pin') return model.control.value;
  if (!model.quotaValue) throw new Error(`${model.name} has no daily_quota field; pin the cohort to control instead.`);
  return model.quotaValue(fix.quota);
};

const featureSegments = async (token: string, featureId: number) =>
  asList(await admin(token, 'GET', `/api/v1/features/feature-segments/?environment=${getState().environmentId}&feature=${featureId}`));

const findSegment = async (token: string, name: string) =>
  asList(await admin(token, 'GET', `/api/v1/projects/${getState().projectId}/segments/?q=${encodeURIComponent(name)}`)).find((x) => x.name === name) ?? null;

export type GuardrailStatus = {
  active: boolean; cohort?: string; segment?: string; value?: string | null; appliedAt?: string | null; appliedBy?: string | null; auditId?: number | null;
  precedence: { name: string; priority: number }[]; error?: string;
};

export const isGuardrail = isGuardrailSegment;

export async function guardrailStatus(token: string, model: Flag, flag: FlagRef): Promise<GuardrailStatus> {
  const fss = await featureSegments(token, flag.featureId);
  const precedence = fss.map((x) => ({ name: x.segment_name as string, priority: x.priority as number }));
  const fs = fss.find((x) => isGuardrailSegment(x.segment_name));
  if (!fs) return { active: false, precedence };
  // shortcut: read from Flagsmith's tables. The env featurestates API omits segment overrides and the
  // open-source audit API returns no rows; switch to the API if either changes upstream.
  const [value, audit] = await Promise.all([
    db().query(`SELECT v.string_value FROM features_featurestate f JOIN features_featurestatevalue v ON v.feature_state_id = f.id
      WHERE f.feature_segment_id = $1 AND f.deleted_at IS NULL ORDER BY f.id DESC LIMIT 1`, [fs.id]),
    db().query(`SELECT a.id, a.created_date, u.email FROM audit_auditlog a LEFT JOIN users_ffadminuser u ON u.id = a.author_id
      WHERE a.project_id = $1 AND a.log ILIKE '%segment override%' AND a.log LIKE $2 ORDER BY a.created_date DESC LIMIT 1`,
      [getState().projectId, `%'${model.name}'%`]),
  ]);
  const a = audit.rows[0];
  return {
    active: true, cohort: cohortOf(fs.segment_name), segment: fs.segment_name, value: (value.rows[0]?.string_value as string | undefined) ?? null,
    appliedAt: a?.created_date ?? null, appliedBy: a?.email ?? null, auditId: a?.id ?? null, precedence,
  };
}

// Human-approved: called only from POST /api/guardrail with the approver's own token.
export async function applyGuardrail(token: string, model: Flag, flag: FlagRef, fix: Fix, cohort: string) {
  const s = getState();
  const value = fixValue(fix, model);
  // Replacing a previous fix on this flag (any cohort): drop it first.
  await removeOverrides(token, flag);
  // 1. Segment: plan EQUAL "<cohort>"
  const name = segmentName(cohort);
  const segment = (await findSegment(token, name)) ?? await admin(token, 'POST', `/api/v1/projects/${s.projectId}/segments/`, {
    name, project: s.projectId,
    description: `Created by FlagLedger: caps the cost of paid features for plan = ${cohort}`,
    rules: [{ type: 'ALL', rules: [{ type: 'ANY', rules: [], conditions: [{ property: 'plan', operator: 'EQUAL', value: cohort }] }], conditions: [] }],
  });
  // 2. Override. Every variant gets 0% so members get this exact value (otherwise the experiment's split is inherited).
  await admin(token, 'POST', `/api/v1/environments/${s.environmentKey}/features/${flag.featureId}/create-segment-override/`, {
    feature_segment: { segment: segment.id },
    enabled: true,
    feature_state_value: { type: 'unicode', string_value: value },
    multivariate_feature_state_values: flag.optionIds.map((id) => ({ multivariate_feature_option: id, percentage_allocation: 0 })),
  });
  // 3. Priority: above Flagsmith's system segment "experiment-<id>-rollout", which otherwise wins.
  const fss = await featureSegments(token, flag.featureId);
  const ordered = [...fss.filter((x) => x.segment === segment.id), ...fss.filter((x) => x.segment !== segment.id).sort((a, b) => a.priority - b.priority)];
  await admin(token, 'POST', '/api/v1/features/feature-segments/update-priorities/', ordered.map((x, i) => ({ id: x.id, priority: i })));
  return { value };
}

// Removes this flag's guardrail overrides; returns the segments they used.
async function removeOverrides(token: string, flag: FlagRef) {
  const used: number[] = [];
  for (const fs of (await featureSegments(token, flag.featureId)).filter((x) => isGuardrailSegment(x.segment_name))) {
    await admin(token, 'DELETE', `/api/v1/features/feature-segments/${fs.id}/`);
    used.push(fs.segment);
  }
  return used;
}

// Revert: removes this flag's override; deletes a guardrail segment once no flag uses it.
export async function removeGuardrail(token: string, flag: FlagRef) {
  const segments = await removeOverrides(token, flag);
  for (const id of segments) {
    // shortcut: counts the segment's remaining overrides in Flagsmith's table, across every flag and environment.
    const left = (await db().query('SELECT count(*)::int AS n FROM features_featuresegment WHERE segment_id = $1', [id])).rows[0].n;
    if (!left) await admin(token, 'DELETE', `/api/v1/projects/${getState().projectId}/segments/${id}/`);
  }
  return segments.length > 0;
}
