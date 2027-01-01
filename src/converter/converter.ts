/**
 * Defines the conversion between an HTML attribute value and a JavaScript value.
 *
 * @template T The JavaScript value type.
 */
export interface Converter<T> {
  /**
   * Converts an HTML attribute value into a JavaScript value.
   *
   * @param value The HTML attribute value.
   * @returns The converted JavaScript value.
   */
  toProperty(value: string | null): T;

  /**
   * Converts a JavaScript value into an HTML attribute value.
   *
   * @param value The JavaScript value.
   * @returns The HTML attribute value, or `null` to remove the attribute.
   */
  toAttribute(value: T): string | null;
}

/**
 * A converter that preserves string values without modification.
 *
 * An absent attribute is converted to `null`.
 */
export const nullableStringConverter = {
  toProperty(value) {
    return value;
  },
  toAttribute(value) {
    return value;
  },
} satisfies Converter<string | null>;

/**
 * A converter that represents boolean values through attribute presence.
 *
 * An absent attribute is converted to `false`.
 * A present attribute is converted to `true`, regardless of its value.
 * A `true` value is converted to an empty string, while `false` removes the attribute.
 */
export const booleanConverter = {
  toProperty(value) {
    if (value === null) return false;

    return true;
  },
  toAttribute(value) {
    if (!value) return null;

    return "";
  },
} satisfies Converter<boolean>;

/**
 * A converter that converts between numeric and string representations.
 *
 * An absent attribute is converted to `null`.
 * Invalid numeric strings are converted to `NaN`.
 */
export const nullableNumberConverter = {
  toProperty(value) {
    if (value === null) return null;

    return Number(value);
  },
  toAttribute(value) {
    if (value === null) return null;

    return value.toString();
  },
} satisfies Converter<number | null>;
