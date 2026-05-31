// src/services/ats.js — ATS Scoring Engine
// Scores CVs against aviation industry keywords and best practices

// ── Aviation keyword banks ──
const KEYWORD_BANKS = {
  gse: [
    "GSE","ground support equipment","hydraulics","pneumatics","GPU","TLD","ASU",
    "tow tractor","belt loader","baggage cart","de-icing","aircraft tug",
    "IBM Maximo","SAP","preventive maintenance","corrective maintenance",
  ],
  aircraft: [
    "MRO","maintenance repair overhaul","airworthiness","EASA","GACA","FAA",
    "Part-145","CAMO","line maintenance","base maintenance","heavy check",
    "A check","C check","avionics","hydraulic system","fuel system",
  ],
  certifications: [
    "GACA license","EASA Part-66","B1 license","B2 license","A license",
    "IOSH","NEBOSH","OSHA","Lean Six Sigma","Six Sigma","ISO 9001",
    "SMS","safety management","airside driving","dangerous goods",
  ],
  management: [
    "team leader","supervisor","manager","coordinator","planning",
    "budget","cost reduction","KPI","SLA","vendor management",
    "project management","PMP","stakeholder","procurement",
  ],
  soft: [
    "communication","teamwork","problem solving","initiative","leadership",
    "attention to detail","time management","reliability","adaptability",
  ],
  quantifiers: [
    /\d+%/,/\d+\s*years?/,/\d+\s*million/,/\d+\s*aircraft/,
    /\d+\s*team/,/saved\s*\$?\d+/,/reduced.*\d+/,/improved.*\d+/,
  ],
};

// ── Section checkers ──
const SECTIONS = {
  summary:        /professional summary|career objective|profile|about/i,
  experience:     /work experience|employment|career history/i,
  education:      /education|qualification|degree|university|college/i,
  skills:         /skills|competencies|technical skills|core skills/i,
  certifications: /certifications?|licenses?|accreditations?/i,
  achievements:   /achievements?|accomplishments?|awards?/i,
};

// ── Formatting checks ──
function checkFormatting(text) {
  const issues  = [];
  const passes  = [];
  const length  = text.split(/\s+/).length;

  if (length < 200) issues.push("CV is too short (under 200 words)");
  else if (length > 1200) issues.push("CV may be too long (over 1200 words)");
  else passes.push(`Good length: ~${length} words`);

  if (/[^\x00-\x7F]/.test(text) && !/[\u0600-\u06FF]/.test(text))
    issues.push("Special characters detected — may cause ATS parsing issues");

  if (!/\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/.test(text))
    issues.push("No email address found");
  else passes.push("Email address present");

  if (!/\+?\d[\d\s\-()]{8,}/.test(text))
    issues.push("No phone number found");
  else passes.push("Phone number present");

  return { issues, passes };
}

// ── Main scoring function ──
function scoreCV(text) {
  const textLower   = text.toLowerCase();
  const scores      = {};
  const details     = {};
  const suggestions = [];

  // 1. Keyword match scores
  for (const [category, keywords] of Object.entries(KEYWORD_BANKS)) {
    if (category === "quantifiers") continue;
    const found = keywords.filter(kw =>
      typeof kw === "string"
        ? textLower.includes(kw.toLowerCase())
        : kw.test(text)
    );
    const pct = Math.round((found.length / keywords.length) * 100);
    scores[category]  = Math.min(pct, 100);
    details[category] = { found: found.slice(0,5), total: keywords.length, matched: found.length };

    if (found.length < 3) {
      suggestions.push(`Add more ${category} keywords (found ${found.length}/${keywords.length})`);
    }
  }

  // 2. Quantifiers (numbers + achievements)
  const quantMatches = KEYWORD_BANKS.quantifiers.filter(rx => rx.test(text));
  scores.quantifiers  = Math.min(quantMatches.length * 20, 100);
  if (quantMatches.length < 3)
    suggestions.push("Add more quantified achievements (numbers, percentages, years)");

  // 3. Section presence
  const sectionScores = {};
  let sectionCount    = 0;
  for (const [name, regex] of Object.entries(SECTIONS)) {
    const present = regex.test(text);
    sectionScores[name] = present;
    if (present) sectionCount++;
    else suggestions.push(`Add a ${name.charAt(0).toUpperCase()+name.slice(1)} section`);
  }
  scores.sections = Math.round((sectionCount / Object.keys(SECTIONS).length) * 100);

  // 4. Formatting
  const fmt = checkFormatting(text);
  scores.formatting = Math.max(0, 100 - (fmt.issues.length * 20));
  if (fmt.issues.length) suggestions.push(...fmt.issues);

  // 5. Overall score (weighted)
  const weights = {
    gse:            0.20,
    aircraft:       0.15,
    certifications: 0.20,
    management:     0.10,
    soft:           0.05,
    quantifiers:    0.15,
    sections:       0.10,
    formatting:     0.05,
  };

  let overall = 0;
  for (const [key, weight] of Object.entries(weights)) {
    overall += (scores[key] || 0) * weight;
  }
  overall = Math.round(overall);

  // 6. ATS grade
  const grade =
    overall >= 85 ? "A" :
    overall >= 70 ? "B" :
    overall >= 55 ? "C" :
    overall >= 40 ? "D" : "F";

  const gradeLabel = {
    A: "Excellent — likely to pass ATS filters",
    B: "Good — minor improvements recommended",
    C: "Average — needs keyword optimisation",
    D: "Below average — significant improvements needed",
    F: "Poor — major rewrite recommended",
  }[grade];

  return {
    overall,
    grade,
    gradeLabel,
    scores,
    details,
    sections: sectionScores,
    formatting: fmt,
    suggestions: suggestions.slice(0, 8), // top 8
    topMissingKeywords: Object.entries(details)
      .flatMap(([cat, d]) =>
        KEYWORD_BANKS[cat]?.filter(kw =>
          typeof kw === "string" && !textLower.includes(kw.toLowerCase())
        ).slice(0,2) || []
      )
      .slice(0, 10),
  };
}

module.exports = { scoreCV };
