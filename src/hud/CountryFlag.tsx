interface CountryFlagProps {
  code?: string | null;
  formableId?: string | null;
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
 * Renders crisp 4:3 flags/emblems:
 * - Formable empires -> `/flags/emblems/<formableId>.svg`
 * - Kurdistan (`kur` / `KUR`) -> `/flags/kur.svg`
 * - All 250 ISO countries -> `flag-icons` SVGs
 */
export function CountryFlag({ code, formableId, size = 'sm', className = '' }: CountryFlagProps) {
  if (formableId) {
    return (
      <img
        src={`${import.meta.env.BASE_URL}flags/emblems/${formableId}.svg`}
        alt=""
        className={`inline-block shrink-0 object-cover ring-1 ring-amber-300/40 ${SIZE_CLASSES[size]} ${className}`}
        aria-hidden
      />
    );
  }
  const clean = (code ?? '').toLowerCase();
  if (clean === 'kur') {
    return (
      <img
        src={`${import.meta.env.BASE_URL}flags/kur.svg`}
        alt=""
        className={`inline-block shrink-0 object-cover ring-1 ring-white/20 ${SIZE_CLASSES[size]} ${className}`}
        aria-hidden
      />
    );
  }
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
