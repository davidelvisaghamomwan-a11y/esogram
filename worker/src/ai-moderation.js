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
  // Suggestive and very_suggestive describe clothing and pose. Normal fashion
  // photos often score high there, so only explicit nudity or sexual signals
  // can mark a photo sensitive or blocked.
  const score = Math.max(sexualActivity, sexualDisplay, erotica);

  const categoryScores = [['sexual_activity', sexualActivity], ['sexual_display', sexualDisplay], ['erotica', erotica]].sort((a, b) => b[1] - a[1]);

  // Explicit sexual activity/display is blocked at high confidence. Borderline
  // or contextual cases are held for a human moderator instead of auto-banned.
  let decision = 'approved';
  if (sexualActivity >= 0.82 || sexualDisplay >= 0.86 || erotica >= 0.92) {
    decision = 'blocked';
  } else if (
    sexualActivity >= 0.45 ||
    sexualDisplay >= 0.50 ||
    erotica >= 0.65
  ) {
    decision = 'review';
  }
  const category = decision === 'approved' ? 'none' : categoryScores[0][1] >= 0.01 ? categoryScores[0][0] : 'none';
  return {
    decision,
    category,
    score,
    scores: { sexual_activity: sexualActivity, sexual_display: sexualDisplay, erotica, very_suggestive: verySuggestive, suggestive },
  };
}

function collectModelValues(value, key, found = [], depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return found;
  if (Object.prototype.hasOwnProperty.call(value, key)) found.push(value[key]);
  if (Array.isArray(value)) {
    for (const item of value) collectModelValues(item, key, found, depth + 1);
  } else {
    for (const child of Object.values(value)) collectModelValues(child, key, found, depth + 1);
  }
  return found;
}

function readPath(value, path) {
  return path.split('.').reduce((cursor, key) => cursor && typeof cursor === 'object' ? cursor[key] : undefined, value);
}
function maximumPathScore(nodes, paths) {
  const values = [];
  for (const node of nodes) {
    for (const path of paths) {
      const value = Number(readPath(node, path));
      if (Number.isFinite(value) && value >= 0 && value <= 1) values.push(value);
    }
  }
  return values.length ? Math.max(...values) : null;
}

export function classifySightengineResult(result) {
  const signals = [];
  const nudityObjects = collectNudity(result);
  if (nudityObjects.length) {
    const policy = decide(nudityObjects);
    signals.push({ category: policy.category === 'none' ? 'adult_content' : policy.category, score: policy.score, decision: policy.decision, scores: policy.scores });
  }

  // Model names and response roots follow Sightengine's current visual
  // moderation reference. Borderline detections are queued for human review.
  const policies = [
    { model: 'violence', category: 'violence', paths: ['classes.physical_violence', 'classes.firearm_threat'], review: 0.48, block: 0.84 },
    { model: 'weapon', category: 'weapon', paths: ['classes.firearm', 'classes.knife', 'classes.firearm_gesture', 'firearm_action.aiming_threat', 'firearm_action.aiming_camera'], review: 0.58, block: 0.90 },
    { model: 'gore', category: 'gore', paths: ['prob'], review: 0.45, block: 0.82 },
    { model: 'offensive', category: 'hate_or_offensive', paths: ['nazi', 'confederate', 'supremacist', 'terrorist', 'middle_finger'], review: 0.72, block: 0.92 },
    { model: 'self-harm', category: 'self_harm', paths: ['prob'], review: 0.35, block: 0.78 },
    { model: 'recreational_drug', category: 'recreational_drugs', paths: ['prob'], review: 0.75, block: 0.94 },
  ];
  for (const policy of policies) {
    const nodes = collectModelValues(result, policy.model);
    if (!nodes.length) continue;
    const score = maximumPathScore(nodes, policy.paths);
    if (score === null) continue;
    const decision = score >= policy.block ? 'blocked' : score >= policy.review ? 'review' : 'approved';
    signals.push({ category: policy.category, score, decision, scores: { [policy.model]: score } });
  }

  if (!signals.length) return { decision: 'review', category: 'unrecognized_model_response', score: 0, scores: {}, evidence: { frame_count: 0 } };
  const rank = { approved: 0, review: 1, blocked: 2 };
  const selected = signals.reduce((best, item) => rank[item.decision] > rank[best.decision] ? item : best, signals[0]);
  return {
    decision: selected.decision,
    category: selected.category,
    score: Math.max(...signals.map((item) => item.score)),
    scores: Object.assign({}, ...signals.map((item) => item.scores)),
    evidence: { models: signals.map(({ category, score, decision }) => ({ category, score, decision })), frame_count: nudityObjects.length },
  };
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
  form.append('models', String(env.SIGHTENGINE_MODELS || 'nudity-2.1,violence,weapon,gore-2.0,offensive-2.0,self-harm,recreational_drug'));
  form.append('api_user', apiUser);
  form.append('api_secret', apiSecret);

  const response = await fetch(isVideo ? VIDEO_ENDPOINT : IMAGE_ENDPOINT, {
    method: 'POST',
    body: form,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.status !== 'success') {
    // Fail closed: the caller must not publish media when the classifier fails.
    // Keep only the documented numeric error code and HTTP status. Provider
    // messages and request bodies may contain credentials or media details.
    const error = new Error('Sightengine could not complete the moderation scan');
    const providerCode = Number(result?.error?.code);
    error.providerCode = Number.isSafeInteger(providerCode) && providerCode > 0 ? providerCode : null;
    error.providerStatus = response.status;
    throw error;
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
    evidence: policy.evidence ?? { scores: policy.scores },
  };
}
