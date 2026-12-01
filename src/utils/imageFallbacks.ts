// Zero-external-dependency SVG data URIs for resilient food and campus visuals
// Avoids network failure or sandbox image blocking

const createFoodSvg = (title: string, bgGradient: [string, string], iconType: 'plate' | 'cup' | 'bowl' | 'snack') => {
  const iconSvg = {
    plate: `<circle cx="50" cy="50" r="38" fill="none" stroke="white" stroke-width="3" stroke-opacity="0.85"/>
            <circle cx="50" cy="50" r="28" fill="none" stroke="white" stroke-width="2" stroke-opacity="0.6"/>
            <path d="M42 50 Q50 42 58 50 Q50 58 42 50 Z" fill="white" fill-opacity="0.9"/>`,
    cup: `<path d="M36 34 L64 34 L60 68 Q60 74 50 74 Q40 74 40 68 Z" fill="none" stroke="white" stroke-width="3" stroke-opacity="0.85"/>
          <path d="M62 40 Q72 40 72 48 Q72 56 60 56" fill="none" stroke="white" stroke-width="3" stroke-opacity="0.85"/>
          <path d="M45 28 Q47 22 45 16" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7"/>
          <path d="M53 28 Q55 22 53 16" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7"/>`,
    bowl: `<path d="M28 44 Q50 44 72 44 Q70 70 50 70 Q30 70 28 44 Z" fill="none" stroke="white" stroke-width="3" stroke-opacity="0.85"/>
           <path d="M26 44 L74 44" stroke="white" stroke-width="3" stroke-linecap="round" stroke-opacity="0.85"/>
           <path d="M35 34 Q50 24 65 34" fill="none" stroke="white" stroke-width="2" stroke-opacity="0.6"/>`,
    snack: `<path d="M50 28 L72 68 L28 68 Z" fill="none" stroke="white" stroke-width="3" stroke-linejoin="round" stroke-opacity="0.85"/>
            <circle cx="50" cy="52" r="6" fill="white" fill-opacity="0.8"/>`
  }[iconType];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="400" height="400">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgGradient[0]}"/>
        <stop offset="100%" stop-color="${bgGradient[1]}"/>
      </linearGradient>
    </defs>
    <rect width="100" height="100" fill="url(#g)"/>
    <g transform="translate(0, -6)">
      ${iconSvg}
    </g>
    <text x="50" y="86" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="7.5" font-weight="700" fill="white" fill-opacity="0.95" text-anchor="middle" letter-spacing="0.5">${title}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const FALLBACK_FOOD_IMAGES: Record<string, string> = {
  default: createFoodSvg('DIGICANTEEN', ['#0f172a', '#1e293b'], 'plate'),
  lunch: createFoodSvg('LUNCH SPECIAL', ['#ea580c', '#c2410c'], 'plate'),
  breakfast: createFoodSvg('BREAKFAST', ['#d97706', '#b45309'], 'plate'),
  beverages: createFoodSvg('HOT BEVERAGE', ['#475569', '#334155'], 'cup'),
  snacks: createFoodSvg('CRISPY SNACKS', ['#b45309', '#92400e'], 'snack'),
  juice: createFoodSvg('FRESH JUICE', ['#059669', '#047857'], 'cup'),
  desserts: createFoodSvg('SWEET DESSERT', ['#db2777', '#be185d'], 'bowl'),
};

export const getFoodFallbackImage = (categoryOrName?: string): string => {
  if (!categoryOrName) return FALLBACK_FOOD_IMAGES.default;
  const lower = categoryOrName.toLowerCase();
  if (lower.includes('lunch') || lower.includes('meal') || lower.includes('rice') || lower.includes('biriyani')) {
    return FALLBACK_FOOD_IMAGES.lunch;
  }
  if (lower.includes('breakfast') || lower.includes('dosa') || lower.includes('idli') || lower.includes('appam')) {
    return FALLBACK_FOOD_IMAGES.breakfast;
  }
  if (lower.includes('tea') || lower.includes('coffee') || lower.includes('beverage')) {
    return FALLBACK_FOOD_IMAGES.beverages;
  }
  if (lower.includes('juice') || lower.includes('shake') || lower.includes('cooler')) {
    return FALLBACK_FOOD_IMAGES.juice;
  }
  if (lower.includes('snack') || lower.includes('samosa') || lower.includes('vada') || lower.includes('puff')) {
    return FALLBACK_FOOD_IMAGES.snacks;
  }
  return FALLBACK_FOOD_IMAGES.default;
};
