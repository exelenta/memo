export const CATEGORIES = Object.freeze(['General','Academics','Research','Projects']);
export function normalizeCategory(value){return CATEGORIES.includes(value)?value:'General';}
