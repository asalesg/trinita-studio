import React from 'react';
import { cn } from '@/lib/utils';

interface TrinitaLogoProps {
  variant?: 'header' | 'hero';
  inverted?: boolean;
  className?: string;
}

function LotusMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Center petal */}
      <path
        d="M32 3C26.5 11.5 26 22 32 30C38 22 37.5 11.5 32 3Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Left inner petal */}
      <path
        d="M30 29C22 26 16 18 14 9C21 12 26.5 19.5 30 29Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right inner petal */}
      <path
        d="M34 29C42 26 48 18 50 9C43 12 37.5 19.5 34 29Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Subtle outer flares */}
      <path
        d="M27 31C18 31 10 27 6 21C12 22 19 25 27 31Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M37 31C46 31 54 27 58 21C52 22 45 25 37 31Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function TrinitaLogo({
  variant = 'header',
  inverted = false,
  className,
}: TrinitaLogoProps) {
  if (variant === 'hero') {
    return (
      <div
        className={cn('inline-flex flex-col items-start select-none', className)}
        translate="no"
      >
        <div className="flex flex-col items-center">
          <LotusMark
            className={cn(
              'w-12 h-7 mb-0.5',
              inverted ? 'text-[#E7C26B]' : 'text-brand-gold'
            )}
          />
          <span
            className={cn(
              'font-display text-3xl sm:text-4xl font-semibold italic tracking-tight leading-none',
              inverted ? 'text-primary-foreground' : 'text-primary'
            )}
          >
            Trinitá
          </span>
          <div className="flex items-center gap-2 mt-1 w-full justify-center">
            <span
              className={cn(
                'h-[1.5px] w-5 rounded-full',
                inverted ? 'bg-[#E7C26B]' : 'bg-brand-gold'
              )}
            />
            <span
              className={cn(
                'text-[10px] font-semibold tracking-[0.26em] uppercase leading-none',
                inverted ? 'text-[#F2D99B]' : 'text-brand-gold'
              )}
            >
              STUDIO
            </span>
            <span
              className={cn(
                'h-[1.5px] w-5 rounded-full',
                inverted ? 'bg-[#E7C26B]' : 'bg-brand-gold'
              )}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)} translate="no">
      <span className="w-9 h-9 rounded-full bg-primary text-[#E7C26B] flex items-center justify-center shrink-0 shadow-2xs">
        <LotusMark className="w-6 h-4" />
      </span>
      <span className="flex flex-col">
        <span className="font-display text-xl font-semibold italic tracking-tight leading-none text-primary dark:text-foreground">
          Trinitá
        </span>
        <span className="flex items-center gap-1.5 mt-1">
          <span className="h-px w-2.5 bg-brand-gold" />
          <span className="text-[9px] font-semibold tracking-[0.22em] uppercase leading-none text-brand-gold">
            STUDIO
          </span>
          <span className="h-px w-2.5 bg-brand-gold" />
        </span>
      </span>
    </div>
  );
}
