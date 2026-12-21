const PLATFORM_SCORES_KEY = 'mindarcade_scores';
const PREFS_KEY = 'sketch_hop_prefs';
const GAME_ID = 'sketch_hop';

const DEFAULT_PREFS = {
  selectedCharacterId: 'uncle-bryan',
  muted: false,
  perCharacterBest: {},
};

function safeGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function loadPrefs() {
  const raw = safeGetItem(PREFS_KEY);
  if (!raw) return { ...DEFAULT_PREFS, perCharacterBest: {} };
  try {
    const parsed = JSON.parse(raw);
    return {
      selectedCharacterId:
        typeof parsed.selectedCharacterId === 'string'
          ? parsed.selectedCharacterId
          : DEFAULT_PREFS.selectedCharacterId,
      muted: Boolean(parsed.muted),
      perCharacterBest:
        parsed.perCharacterBest && typeof parsed.perCharacterBest === 'object'
          ? { ...parsed.perCharacterBest }
          : {},
    };
  } catch {
    return { ...DEFAULT_PREFS, perCharacterBest: {} };
  }
}

export function savePrefs(prefs) {
  safeSetItem(
    PREFS_KEY,
    JSON.stringify({
      selectedCharacterId: prefs.selectedCharacterId,
      muted: Boolean(prefs.muted),
      perCharacterBest: prefs.perCharacterBest || {},
    })
  );
}

export function loadOverallBest() {
  const raw = safeGetItem(PLATFORM_SCORES_KEY);
  if (!raw) return 0;
  try {
    const scores = JSON.parse(raw);
    const val = scores?.[GAME_ID]?.highScore;
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function recordScore(characterId, score) {
  const rounded = Math.max(0, Math.round(score));
  const prefs = loadPrefs();
  const prevCharBest = prefs.perCharacterBest[characterId] || 0;
  const isNewCharBest = rounded > prevCharBest;
  if (isNewCharBest) {
    prefs.perCharacterBest[characterId] = rounded;
    savePrefs(prefs);
  }

  let scores = {};
  const raw = safeGetItem(PLATFORM_SCORES_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') scores = parsed;
    } catch {
      scores = {};
    }
  }
  const prevOverall =
    typeof scores[GAME_ID]?.highScore === 'number' ? scores[GAME_ID].highScore : 0;
  const isNewOverallBest = rounded > prevOverall;
  if (isNewOverallBest) {
    scores[GAME_ID] = {
      ...(scores[GAME_ID] || {}),
      highScore: rounded,
      updatedAt: new Date().toISOString(),
    };
    safeSetItem(PLATFORM_SCORES_KEY, JSON.stringify(scores));
  }

  return {
    overallBest: isNewOverallBest ? rounded : prevOverall,
    characterBest: isNewCharBest ? rounded : prevCharBest,
    isNewOverallBest,
    isNewCharBest,
  };
}
