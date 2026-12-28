interface CountryFlagProps {
  code?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CountryFlagProps['size']>, string> = {
  xs: 'h-3 w-4 rounded-[2px]',
  sm: 'h-[14px] w-[19px] rounded-[2px]',
  md: 'h-[18px] w-6 rounded-[3px]',
  lg: 'h-[26px] w-[35px] rounded-[4px]',
};

/**
 * Renders a crisp 4:3 SVG country flag via `flag-icons` CSS classes.
 * Never uses Unicode emoji flags (Windows renders them as two-letter text).
 */
export function CountryFlag({ code, size = 'sm', className = '' }: CountryFlagProps) {
  const clean = (code ?? '').toLowerCase();
  if (!clean) {
    return (
      <span
        className={`inline-block shrink-0 border border-white/25 bg-white/5 ${SIZE_CLASSES[size]} ${className}`}
        aria-hidden
      />
    );
  }
  return (
    <span
      className={`fi fi-${clean} fis-off inline-block shrink-0 bg-cover bg-center ring-1 ring-white/15 ${SIZE_CLASSES[size]} ${className}`}
      style={{ backgroundSize: 'cover', backgroundPosition: 'center' }}
      aria-hidden
    />
  );
}
