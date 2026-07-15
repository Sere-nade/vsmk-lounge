/** Renders a small flag image via flagcdn.com, matching mkwlounge.gg's approach
 * (emoji flag glyphs render inconsistently across platforms/fonts). */
export function CountryFlag({ countryCode }: { countryCode: string | null | undefined }) {
  if (!countryCode) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://flagcdn.com/16x12/${countryCode.toLowerCase()}.png`}
      width={16}
      height={12}
      alt={countryCode}
      className="inline-block"
    />
  );
}
