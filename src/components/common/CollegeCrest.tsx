import React from 'react';

interface CollegeCrestProps {
  variant?: 'light' | 'blue';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CollegeCrestProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-10 h-10',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export const CollegeCrest: React.FC<CollegeCrestProps> = ({
  variant = 'blue',
  size = 'md',
  className = '',
}) => {
  const isLight = variant === 'light';
  const strokeColor = isLight ? '#0A66D6' : '#FFFFFF';
  const ringBg = isLight ? '#FFFFFF' : '#0A66D6';
  const outerBorder = isLight ? '#CFE1FA' : '#0856B8';

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center shrink-0 shadow-xs ${className}`}
      style={{
        backgroundColor: ringBg,
        border: `2px solid ${outerBorder}`,
      }}
      aria-label="College of Engineering Trikaripur Crest"
    >
      <svg
        viewBox="0 0 64 64"
        className="w-[82%] h-[82%]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-hidden="true"
      >
        {/* Outer double institutional seal ring */}
        <circle cx="32" cy="32" r="28" stroke={strokeColor} strokeWidth="2.2" />
        <circle cx="32" cy="32" r="22" stroke={strokeColor} strokeWidth="1.4" strokeDasharray="2 2" />

        {/* Engineering gear & academic lamp / pillar motif */}
        <path
          d="M21 40H43M23 44H41"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M32 16L42 23V36H22V23L32 16Z"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M32 16V36M26.5 25V36M37.5 25V36"
          stroke={strokeColor}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="32" cy="21.5" r="2" fill={strokeColor} />
      </svg>
    </div>
  );
};
