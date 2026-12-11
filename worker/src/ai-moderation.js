/**
 * Sightengine moderation adapter.
 * Secrets are provided only by Worker bindings; never expose them to the app.
 */
const IMAGE_ENDPOINT = 'https://api.sightengine.com/1.0/check.json';
const VIDEO_ENDPOINT = 'https://api.sightengine.com/1.0/video/check-sync.json';

function asScore(value) {
  const score = Number(value ?? 0);
  return Number.isFinite(score) ? Math.max(0, Math.min(1, score)) : 0;
}

function collectNudity(value, found = [], depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return found;
  if (value.nudity && typeof value.nudity === 'object') found.push(value.nudity);
  if (
    Object.prototype.hasOwnProperty.call(value, 'sexual_activity') ||
    Object.prototype.hasOwnProperty.call(value, 'sexual_display') ||
    Object.prototype.hasOwnProperty.call(value, 'erotica')
  ) found.push(value);
  if (Array.isArray(value)) {
    for (const item of value) collectNudity(item, found, depth + 1);
  } else {
    for (const item of Object.values(value)) collectNudity(item, found, depth + 1);
  }
  return found;
}

function decide(nudityObjects) {
  const max = (key) => Math.max(0, ...nudityObjects.map((item) => asScore(item?.[key])));
  const sexualActivity = max('sexual_activity');
  const sexualDisplay = max('sexual_display');
  const erotica = max('erotica');
  const verySuggestive = max('very_suggestive');
  const suggestive = max('suggestive');
  const score = Math.max(sexualActivity, sexualDisplay, erotica, verySuggestive, suggestive);

  const categoryScores = [['sexual_activity', sexualActivity], ['sexual_display', sexualDisplay], ['erotica', erotica], ['very_suggestive', verySuggestive], ['suggestive', suggestive]].sort((a, b) => b[1] - a[1]);
  const category = categoryScores[0][1] >= 0.01 ? categoryScores[0][0] : 'none';

  // Explicit sexual activity/display is blocked at high confidence. Borderline
  // or contextual cases are held for a human moderator instead of auto-banned.
  let decision = 'approved';
  if (sexualActivity >= 0.82 || sexualDisplay >= 0.86 || erotica >= 0.92) {
    decision = 'blocked';
  } else if (
    sexualActivity >= 0.45 ||
    sexualDisplay >= 0.50 ||
    erotica >= 0.65 ||
    verySuggestive >= 0.82
  ) {
    decision = 'review';
  }
  return {
    decision,
    category,
    score,
    scores: { sexual_activity: sexualActivity, sexual_display: sexualDisplay, erotica, very_suggestive: verySuggestive, suggestive },
  };
}

export function classifySightengineResult(result) {
  const nudityObjects = collectNudity(result);
  if (!nudityObjects.length) return { decision: 'approved', category: 'none', score: 0, scores: {}, evidence: { frame_count: 0 } };
  const policy = decide(nudityObjects);
  return { ...policy, evidence: { nudity: policy.scores, frame_count: nudityObjects.length } };
}

export async function scanMediaWithSightengine(env, { bytes, mimeType, fileName }) {
  const apiUser = String(env.SIGHTENGINE_API_USER ?? '').trim();
  const apiSecret = String(env.SIGHTENGINE_API_SECRET ?? '').trim();
  const enabled = String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() === 'true';

  if (!enabled) {
    return { enabled: false, decision: 'approved', category: 'not_scanned', score: 0, provider: 'sightengine' };
  }
  if (!apiUser || !apiSecret) {
    throw new Error('AI moderation is enabled but Sightengine API credentials are missing');
  }

  const isVideo = String(mimeType ?? '').startsWith('video/');
  const form = new FormData();
  form.append('media', new Blob([bytes], { type: mimeType || 'application/octet-stream' }), fileName || 'upload');
  form.append('models', String(env.SIGHTENGINE_MODELS || 'nudity-2.1'));
  form.append('api_user', apiUser);
  form.append('api_secret', apiSecret);

  const response = await fetch(isVideo ? VIDEO_ENDPOINT : IMAGE_ENDPOINT, {
    method: 'POST',
    body: form,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.status !== 'success') {
    // Fail closed: the caller must not publish media when the classifier fails.
    throw new Error('Sightengine could not complete the moderation scan');
  }

  const policy = classifySightengineResult(result);
  return {
    enabled: true,
    provider: 'sightengine',
    provider_request_id: result.request?.id ?? null,
    decision: policy.decision,
    category: policy.category,
    score: policy.score,
    scores: policy.scores,
    // Keep only moderation signals, not the uploaded media or a full provider payload.
    evidence: { nudity: policy.scores, frame_count: policy.evidence?.frame_count ?? 0 },
  };
}
