/**
 * Types the `meta` every mutation may declare. `changesData: false` marks a mutation whose channel
 * writes nothing to the database, so its success does not count as a change awaiting a backup;
 * every other mutation counts. The file is picked up by `tsconfig` `include`, nothing imports it.
 */
declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { readonly changesData?: false };
  }
}

export {};
