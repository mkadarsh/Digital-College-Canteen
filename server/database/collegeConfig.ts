export interface SingleCollegeConfig {
  id: string;
  name: string;
  code: string;
  shortCode: string;
  emailDomain: string;
  allowedEmailDomains: string[];
}

/**
 * Single-College Deployment Configuration
 * Reads from environment variables with robust defaults for standalone college deployments.
 */
export function getSingleCollegeConfig(): SingleCollegeConfig {
  const name = process.env.COLLEGE_NAME || 'College of Engineering Trikaripur';
  const code = (process.env.COLLEGE_CODE || 'CETKR').toUpperCase();
  const emailDomain = (process.env.COLLEGE_EMAIL_DOMAIN || 'cetkr.ac.in').toLowerCase();
  const rawAllowed =
    process.env.COLLEGE_ALLOWED_DOMAINS || `${emailDomain},student.${emailDomain},college.edu,canteen.demo`;
  const allowedEmailDomains = Array.from(
    new Set(
      rawAllowed
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    )
  );

  const id = `col_${code.toLowerCase()}`;
  return {
    id,
    name,
    code,
    shortCode: code,
    emailDomain,
    allowedEmailDomains,
  };
}

export const CANTEEN_OUTLETS = {
  MAIN: 'can_main',
  COFFEE: 'can_coffee',
  JUICE: 'can_juice',
} as const;
