import { CONTENT } from './content';
import { DIALOGUE } from './dialogue';
import type { Catalog } from './types';
import { UI } from './ui';

/** Every translation, keyed by the English source text. */
export const CATALOG: Catalog = { ...DIALOGUE, ...CONTENT, ...UI };
