/** A "contains" pattern for ILIKE, with the wildcards in the input taken literally. */
export const containing = (term: string) =>
  `%${term.replace(/[\\%_]/g, '\\$&')}%`;
