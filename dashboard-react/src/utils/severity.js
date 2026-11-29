// Consistent severity logic across the application

export const SEVERITY_LEVELS = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
};

export const SEVERITY_CONFIG = {
  [SEVERITY_LEVELS.CRITICAL]: {
    label: 'Critical',
    color: '#EF4444',
    lightColor: '#FCA5A5',
    bgColor: '#FEE2E2',
    priority: 4,
  },
  [SEVERITY_LEVELS.HIGH]: {
    label: 'High',
    color: '#F59E0B',
    lightColor: '#FCD34D',
    bgColor: '#FEF3C7',
    priority: 3,
  },
  [SEVERITY_LEVELS.MEDIUM]: {
    label: 'Medium',
    color: '#3B82F6',
    lightColor: '#93C5FD',
    bgColor: '#DBEAFE',
    priority: 2,
  },
  [SEVERITY_LEVELS.LOW]: {
    label: 'Low',
    color: '#10B981',
    lightColor: '#6EE7B7',
    bgColor: '#D1FAE5',
    priority: 1,
  },
};

// Derive severity from attack type and confidence
export const deriveSeverity = (attackType, confidence) => {
  const highRiskAttacks = ['SQL Injection', 'DDoS', 'Brute Force', 'Malware', 'Ransomware'];
  const mediumRiskAttacks = ['Port Scan', 'XSS Attack', 'Phishing'];
  const lowRiskAttacks = ['Reconnaissance', 'Information Gathering'];

  if (highRiskAttacks.includes(attackType)) {
    if (confidence >= 0.9) return SEVERITY_LEVELS.CRITICAL;
    if (confidence >= 0.7) return SEVERITY_LEVELS.HIGH;
    return SEVERITY_LEVELS.MEDIUM;
  }

  if (mediumRiskAttacks.includes(attackType)) {
    if (confidence >= 0.8) return SEVERITY_LEVELS.HIGH;
    if (confidence >= 0.6) return SEVERITY_LEVELS.MEDIUM;
    return SEVERITY_LEVELS.LOW;
  }

  if (lowRiskAttacks.includes(attackType)) {
    if (confidence >= 0.8) return SEVERITY_LEVELS.MEDIUM;
    return SEVERITY_LEVELS.LOW;
  }

  // Default fallback based on confidence
  if (confidence >= 0.9) return SEVERITY_LEVELS.HIGH;
  if (confidence >= 0.7) return SEVERITY_LEVELS.MEDIUM;
  return SEVERITY_LEVELS.LOW;
};

export const getSeverityConfig = (severity) => {
  return SEVERITY_CONFIG[severity] || SEVERITY_CONFIG[SEVERITY_LEVELS.LOW];
};
