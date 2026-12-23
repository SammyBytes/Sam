// A profile is one of a person's keys for a provider. A flow remembers only its name.

/** `Casa Ñoño` → `CASA_NONO`: the part of a variable's name that tells one profile from another. */
export const profileSlug = (name: string): string =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40).replace(/_+$/, "") || "2";
