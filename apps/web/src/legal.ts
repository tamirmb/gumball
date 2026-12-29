// The facts in the privacy policy and terms that only the operator knows.
// Replace every value in square brackets before going live. Until then both pages say they are drafts.
export const LEGAL = {
  operator: "[LEGAL ENTITY AND ADDRESS]",
  contact: "[CONTACT EMAIL]",
  governingLaw: "[GOVERNING LAW AND COURTS]",
  hosting: "[HOSTING PROVIDER AND COUNTRY]",
  backups: "[BACKUP STORAGE PROVIDER AND COUNTRY]",
  effectiveDate: "[EFFECTIVE DATE]",
};

export const isPlaceholder = (value: string) => value.startsWith("[");
export const isDraft = Object.values(LEGAL).some(isPlaceholder);
