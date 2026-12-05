/**
 * Counting and formatting, done by the platform rather than by hand.
 *
 * Every count in this app used to be written `${n} step${n === 1 ? '' : 's'}`.
 * That is correct for English and for nothing else: Polish needs four forms,
 * Arabic six, Japanese one, and the boundaries are not "is it 1" — Russian
 * picks its singular form for 21 and 101 as well. `Intl.PluralRules` is the
 * API that knows all of that, ships in every runtime this app targets, and is
 * what an i18n library calls underneath. There is no dependency to add here;
 * there is a habit to stop.
 *
 * ### Why one locale, and why it is not the user's
 *
 * The plural category has to agree with the language the *sentence* is in, not
 * with where the reader happens to be. A Polish reader looking at English copy
 * still needs English plural forms — asking `Intl.PluralRules(navigator.language)`
 * for the category of an English noun returns a category English has no word
 * for, and the lookup falls back to `other` by luck rather than by design.
 *
 * The same argument decides number formatting. The interface speaks one
 * language, so it uses one locale throughout; a German decimal comma inside an
 * English sentence reads as a bug, not as a courtesy. `UI_LOCALE` is therefore
 * the single place that changes when this app ships translations, and both
 * concerns move together when it does.
 */

/** The language the interface speaks. Not the reader's locale — see above. */
export const UI_LOCALE = 'en';

/**
 * Word forms keyed by CLDR plural category.
 *
 * `other` is required because every language has it and it is the fallback for
 * any category a given set of forms does not spell out. English only ever needs
 * `one` and `other`; a translated string may supply `zero`, `two`, `few` or
 * `many` as well, and this signature already accepts them.
 */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & {
  other: string;
};

/* Constructing a PluralRules is not free, and these are called inside render.
   One instance per locale, built on first use. */
const pluralRules = new Intl.PluralRules(UI_LOCALE);
const numberFormat = new Intl.NumberFormat(UI_LOCALE);

/** The right form of a word for this count, without the number. */
export function pluralize(count: number, forms: PluralForms): string {
  return forms[pluralRules.select(count)] ?? forms.other;
}

/**
 * A count and its noun: `counted(3, { one: 'link', other: 'links' })` → "3 links".
 *
 * The number is formatted too, so a four-figure count arrives grouped rather
 * than as a wall of digits.
 */
export function counted(count: number, forms: PluralForms): string {
  return `${numberFormat.format(count)} ${pluralize(count, forms)}`;
}

/** A number on its own, grouped for the interface's locale. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return options
    ? new Intl.NumberFormat(UI_LOCALE, options).format(value)
    : numberFormat.format(value);
}

/**
 * A duration, the one way the roadmap writes it: "25m", "1h", "1h 20m".
 *
 * The canvas and the milestone sheet used to disagree — "80m" on a card and
 * "1 h 20 min" beside it in the sheet — so the same task read as two
 * different sizes depending on where you looked.
 */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
