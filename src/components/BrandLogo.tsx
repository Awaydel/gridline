import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="32" height="32" rx="7" fill="#18181B" />
    <path
      d="M9 11.5H23M9 16.5H23M9 21.5H23"
      stroke="#3F3F46"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <path
      d="M12.5 8.5V23.5M19.5 8.5V23.5"
      stroke="#3F3F46"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <path
      d="M7.5 21.5L13 15.5L18 18L24.5 10.5"
      stroke="#3B82F6"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="13" cy="15.5" r="2" fill="#FFFFFF" />
    <circle cx="24.5" cy="10.5" r="2.2" fill="#60A5FA" />
  </svg>
);
