import { v4 as uuidv4 } from 'uuid';
import { jaccardSimilarity, tokenizeSemanticConcepts } from './semanticComparison.js';

export const DEFAULT_MATCH_WEIGHTS = {
  image: 30,
  description: 25,
  attributes: 20,
  location: 15,
  timestamp: 10,
};

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(coordA, coordB) {
  if (
    !coordA ||
    !coordB ||
    typeof coordA.lat !== 'number' ||
    typeof coordA.lng !== 'number' ||
    typeof coordB.lat !== 'number' ||
    typeof coordB.lng !== 'number'
  ) {
    return null;
  }

  const R = 6371;
  const dLat = toRadians(coordB.lat - coordA.lat);
  const dLng = toRadians(coordB.lng - coordA.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(coordA.lat)) *
      Math.cos(toRadians(coordB.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function scoreAttributes(lostReport, foundReport) {
  let earned = 0;
  let possible = 80; // category (45) + color (35) are always present
  const matched = [];
  const diffs = [];

  if (lostReport.category === foundReport.category) {
    earned += 45;
    matched.push(`Category matches (${lostReport.category})`);
  } else {
    diffs.push(`Category mismatch (${lostReport.category} vs ${foundReport.category})`);
  }

  const lostColorConcepts = tokenizeSemanticConcepts(lostReport.color);
  const foundColorConcepts = tokenizeSemanticConcepts(foundReport.color);
  const colorOverlap = jaccardSimilarity(lostColorConcepts, foundColorConcepts);
  if (colorOverlap > 0) {
    const colorPoints = Math.round(35 * Math.min(1, colorOverlap * 1.4));
    earned += colorPoints;
    matched.push(`Compatible color (${lostReport.color} / ${foundReport.color})`);
  } else {
    diffs.push(`Different colors (${lostReport.color} vs ${foundReport.color})`);
  }

  const lostBrand = (lostReport.brand || '').trim().toLowerCase();
  const foundBrand = (foundReport.brand || '').trim().toLowerCase();
  const hasComparableBrand =
    lostBrand &&
    foundBrand &&
    lostBrand !== 'unidentified' &&
    foundBrand !== 'unidentified';

  if (hasComparableBrand) {
    possible += 20;
    if (lostBrand === foundBrand || lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)) {
      earned += 20;
      matched.push(`Brand matches (${lostReport.brand})`);
    } else {
      diffs.push(`Brand differs (${lostReport.brand} vs ${foundReport.brand})`);
    }
  }

  const normalized = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  // Cap at 88 when brand could not be verified on both reports so missing brand never grants 100%
  const finalScore = hasComparableBrand ? normalized : Math.min(88, normalized);

  return {
    score: finalScore,
    matched,
    diffs,
  };
}

export function scoreLocation(lostReport, foundReport) {
  const lostFloor = extractFloor(lostReport.locationText);
  const foundFloor = extractFloor(foundReport.locationText);
  const floorDifference =
    lostFloor && foundFloor && lostFloor !== foundFloor
      ? `Different floors (${lostFloor} vs ${foundFloor}); treated as a minor location difference`
      : null;
  const distanceKm = haversineDistanceKm(lostReport.coordinates, foundReport.coordinates);

  if (distanceKm !== null) {
    let score = 5;
    if (distanceKm <= 0.2) score = 100;
    else if (distanceKm <= 0.5) score = 92;
    else if (distanceKm <= 1.0) score = 82;
    else if (distanceKm <= 3.0) score = 65;
    else if (distanceKm <= 10.0) score = 40;
    else if (distanceKm <= 25.0) score = 20;

    return {
      score,
      basis: 'gps_haversine',
      distanceKm: Number(distanceKm.toFixed(2)),
      reason:
        distanceKm <= 1.0
          ? `Reported within ${distanceKm.toFixed(2)} km of each other`
          : `Reported ${distanceKm.toFixed(2)} km apart`,
      difference: floorDifference,
    };
  }

  // Floor numbers identify a sub-location, not a different building or site.
  const lostLoc = tokenizeSemanticConcepts(normalizeLocationForComparison(lostReport.locationText));
  const foundLoc = tokenizeSemanticConcepts(normalizeLocationForComparison(foundReport.locationText));
  const overlap = jaccardSimilarity(lostLoc, foundLoc);
  const approxScore = Math.min(75, Math.round(overlap * 95));

  return {
    score: approxScore,
    basis: 'text_approximate',
    distanceKm: null,
    reason:
      approxScore >= 40
        ? `Approximate locations overlap (${lostReport.locationText} / ${foundReport.locationText})`
        : 'Approximate location text has low overlap (GPS not provided)',
    difference: floorDifference,
  };
}

const FLOOR_PATTERN =
  /\b(?:(?:\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ground|basement)\s+(?:floor|fl|level)|(?:floor|fl|level)\s+(?:\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ground|basement))\b/i;

function extractFloor(locationText = '') {
  const match = String(locationText).match(FLOOR_PATTERN);
  return match ? match[0].toLowerCase().replace(/\s+/g, ' ') : null;
}

function normalizeLocationForComparison(locationText = '') {
  return String(locationText)
    .replace(FLOOR_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreTimestamp(lostReport, foundReport) {
  if (!lostReport.eventDate || !foundReport.eventDate) {
    return {
      score: 0,
      available: false,
      reason: 'Missing date on one or both reports',
    };
  }

  const lostMs = Date.parse(`${lostReport.eventDate}T00:00:00Z`);
  const foundMs = Date.parse(`${foundReport.eventDate}T00:00:00Z`);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return {
      score: 0,
      available: false,
      reason: 'Invalid date format',
    };
  }

  const diffDays = Math.round((foundMs - lostMs) / (1000 * 60 * 60 * 24));

  if (diffDays < -1) {
    return {
      score: 5,
      available: true,
      reason: `Found date (${foundReport.eventDate}) is earlier than lost date (${lostReport.eventDate})`,
    };
  }

  if (diffDays === -1) {
    return {
      score: 35,
      available: true,
      reason: 'Dates are within 1 day (minor date discrepancy)',
    };
  }

  if (diffDays === 0) {
    if (lostReport.eventTime && foundReport.eventTime) {
      if (foundReport.eventTime >= lostReport.eventTime) {
        return {
          score: 100,
          available: true,
          reason: `Found on the same day (${foundReport.eventDate}) after the reported lost time`,
        };
      }
      return {
        score: 55,
        available: true,
        reason: `Same day (${foundReport.eventDate}), though found time precedes reported lost time`,
      };
    }
    return {
      score: 92,
      available: true,
      reason: `Reported on the same day (${foundReport.eventDate})`,
    };
  }

  if (diffDays === 1) {
    return { score: 85, available: true, reason: 'Found 1 day after item was lost' };
  }
  if (diffDays <= 3) {
    return { score: 70, available: true, reason: `Found ${diffDays} days after item was lost` };
  }
  if (diffDays <= 7) {
    return { score: 50, available: true, reason: `Found ${diffDays} days after item was lost` };
  }
  if (diffDays <= 30) {
    return { score: 25, available: true, reason: `Found ${diffDays} days later` };
  }

  return { score: 10, available: true, reason: `Found ${diffDays} days later` };
}

export function computeWeightedMatchScore({
  lostReport,
  foundReport,
  semanticResult,
  weights = DEFAULT_MATCH_WEIGHTS,
}) {
  if (!lostReport || !foundReport) {
    throw new Error('Both lostReport and foundReport are required.');
  }
  if (lostReport.type === foundReport.type) {
    throw new Error('Cannot match two reports of the same type.');
  }

  const normalizedLost = lostReport.type === 'lost' ? lostReport : foundReport;
  const normalizedFound = foundReport.type === 'found' ? foundReport : lostReport;

  const w = {
    image: Number(weights.image ?? DEFAULT_MATCH_WEIGHTS.image),
    description: Number(weights.description ?? DEFAULT_MATCH_WEIGHTS.description),
    attributes: Number(weights.attributes ?? DEFAULT_MATCH_WEIGHTS.attributes),
    location: Number(weights.location ?? DEFAULT_MATCH_WEIGHTS.location),
    timestamp: Number(weights.timestamp ?? DEFAULT_MATCH_WEIGHTS.timestamp),
  };

  const totalWeight = w.image + w.description + w.attributes + w.location + w.timestamp;
  const safeTotalWeight = totalWeight > 0 ? totalWeight : 100;

  const hasImageScore =
    semanticResult &&
    typeof semanticResult.imageVisualSimilarity === 'number' &&
    normalizedLost.aiAnalysis?.analysisStatus === 'completed' &&
    normalizedFound.aiAnalysis?.analysisStatus === 'completed';

  const imageScore = hasImageScore
    ? Math.max(0, Math.min(100, Math.round(semanticResult.imageVisualSimilarity)))
    : 0;

  const descriptionScore = Math.max(
    0,
    Math.min(100, Math.round(semanticResult?.descriptionSimilarity || 0))
  );

  const attrResult = scoreAttributes(normalizedLost, normalizedFound);
  const locResult = scoreLocation(normalizedLost, normalizedFound);
  const timeResult = scoreTimestamp(normalizedLost, normalizedFound);

  const evidenceAvailable = {
    image: Boolean(hasImageScore),
    description: true,
    attributes: true,
    location: true,
    timestamp: timeResult.available,
  };
  const availableEvidenceWeight = Object.keys(w).reduce(
    (sum, key) => sum + (evidenceAvailable[key] ? w[key] : 0),
    0
  );
  const effectiveWeights = Object.fromEntries(
    Object.keys(w).map((key) => [
      key,
      evidenceAvailable[key] && availableEvidenceWeight > 0
        ? (w[key] * totalWeight) / availableEvidenceWeight
        : 0,
    ])
  );

  const effectiveWeightPercent = (key) =>
    safeTotalWeight > 0 ? (effectiveWeights[key] / safeTotalWeight) * 100 : 0;
  const contribution = (score, weight) =>
    Number(((score * weight) / safeTotalWeight).toFixed(2));

  const breakdown = {
    image: {
      score: imageScore,
      weight: w.image,
      effectiveWeight: effectiveWeights.image,
      effectiveWeightPercent: effectiveWeightPercent('image'),
      weightedContribution: contribution(imageScore, effectiveWeights.image),
      available: hasImageScore,
      basis: hasImageScore ? 'visual_ai_comparison' : 'missing_image',
    },
    description: {
      score: descriptionScore,
      weight: w.description,
      effectiveWeight: effectiveWeights.description,
      effectiveWeightPercent: effectiveWeightPercent('description'),
      weightedContribution: contribution(descriptionScore, effectiveWeights.description),
      available: true,
      basis: semanticResult?.source || 'demo',
    },
    attributes: {
      score: attrResult.score,
      weight: w.attributes,
      effectiveWeight: effectiveWeights.attributes,
      effectiveWeightPercent: effectiveWeightPercent('attributes'),
      weightedContribution: contribution(attrResult.score, effectiveWeights.attributes),
      available: true,
      basis: 'category_color_brand',
    },
    location: {
      score: locResult.score,
      weight: w.location,
      effectiveWeight: effectiveWeights.location,
      effectiveWeightPercent: effectiveWeightPercent('location'),
      weightedContribution: contribution(locResult.score, effectiveWeights.location),
      available: true,
      basis: locResult.basis,
      distanceKm: locResult.distanceKm,
    },
    timestamp: {
      score: timeResult.score,
      weight: w.timestamp,
      effectiveWeight: effectiveWeights.timestamp,
      effectiveWeightPercent: effectiveWeightPercent('timestamp'),
      weightedContribution: contribution(timeResult.score, effectiveWeights.timestamp),
      available: timeResult.available,
      basis: 'event_date_time',
    },
  };

  const confidenceScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        breakdown.image.weightedContribution +
          breakdown.description.weightedContribution +
          breakdown.attributes.weightedContribution +
          breakdown.location.weightedContribution +
          breakdown.timestamp.weightedContribution
      )
    )
  );

  const matchingAttributes = Array.from(
    new Set([
      ...attrResult.matched,
      ...(semanticResult?.matchingPoints || []),
      ...(semanticResult?.itemNameSimilarity >= 55
        ? [`Item names are semantically similar (${semanticResult.itemNameSimilarity}%)`]
        : []),
      ...(locResult.score >= 50 ? [locResult.reason] : []),
      ...(timeResult.score >= 70 ? [timeResult.reason] : []),
    ])
  );

  const differences = Array.from(
    new Set([
      ...attrResult.diffs,
      ...(semanticResult?.differences || []),
      ...(semanticResult?.itemNameSimilarity < 30
        ? [`Item names have low semantic overlap (${semanticResult.itemNameSimilarity}%)`]
        : []),
      ...(locResult.difference ? [locResult.difference] : []),
      ...(locResult.score < 40 ? [locResult.reason] : []),
      ...(timeResult.score < 40 ? [timeResult.reason] : []),
    ])
  );

  const recommendedAction =
    confidenceScore >= 75
      ? 'Strong candidate match. Proceed to private ownership verification before any handover (Phase 5).'
      : 'Potential match found. Review item details and wait for ownership verification before confirming.';

  return {
    matchId: `match-${uuidv4()}`,
    lostReportId: normalizedLost.reportId,
    foundReportId: normalizedFound.reportId,
    lostOwnerUid: normalizedLost.ownerUid,
    foundOwnerUid: normalizedFound.ownerUid,
    confidenceScore,
    breakdown,
    matchingAttributes,
    differences,
    reasons: matchingAttributes,
    recommendedAction,
    comparisonSource: semanticResult?.source || 'demo',
    isSimulated: Boolean(semanticResult?.isSimulated ?? true),
    label:
      semanticResult?.source === 'gemini'
        ? 'Gemini AI Potential Match (Unverified)'
        : 'DEMO Simulated Potential Match (Unverified)',
  };
}
