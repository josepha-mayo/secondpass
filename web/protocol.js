"use strict";

// A = unaided, B = probability × projected area, C = probability × predicted
// conditional target mass. Numbers index physical tray identities, not periods.
const sequences = Object.freeze([
  ["ABC", "123"], ["ACB", "132"], ["BAC", "321"],
  ["BCA", "312"], ["CAB", "231"], ["CBA", "213"]
].map(s=>Object.freeze(s)));

function assignment(slot, block = 1) {
  if (!Number.isInteger(block) || block < 1 || block > 3)
    throw new RangeError("Use one of the three cyclic tray blocks.");
  if (!Number.isInteger(slot) || slot < 1 || slot > sequences.length)
    throw new RangeError("Use one of the six assignment slots.");
  const [order,trays] = sequences[slot-1];
  return [...order].map((arm,k)=>({period:k+1,arm,tray:(Number(trays[k])+block-2)%3+1}));
}

const score = (piece, arm) => {
  if (arm === "B") return piece.probability * piece.area;
  if (arm === "C") {
    // The research export stores this score directly to avoid a lossy round-trip.
    if (!Number.isFinite(piece.probabilityEstimatedTargetMass) || piece.probabilityEstimatedTargetMass < 0)
      throw new TypeError("Missing frozen probability × conditional mass score.");
    return piece.probabilityEstimatedTargetMass;
  }
  throw new RangeError("Only the two assisted arms rank pieces.");
};

function shortlist(pieces,arm,limit=5) {
  if (arm==="A") return [];
  if (!Number.isInteger(limit) || limit < 0) throw new RangeError("Invalid shortlist size.");
  return pieces.map(p=>({id:p.id,score:score(p,arm)}))
    .sort((a,b)=>b.score-a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0,limit).map(p=>p.id);
}

function residualGate(referenceGrams, candidateGrams, required=.15) {
  if (!Number.isFinite(referenceGrams) || referenceGrams <= 0 ||
      !Number.isFinite(candidateGrams) || candidateGrams < 0 ||
      !Number.isFinite(required) || required < 0 || required > 1) {
    throw new RangeError("A positive reference, non-negative candidate and fractional threshold are required.");
  }
  const ceiling = referenceGrams*(1-required);
  return {ceiling, gap:candidateGrams-ceiling,
    relativeReduction:1-candidateGrams/referenceGrams, passed:candidateGrams<=ceiling};
}

if (typeof module !== "undefined") module.exports = {sequences,assignment,shortlist,residualGate};
else window.SecondPassProtocol = {sequences,assignment,shortlist,residualGate};
