/**
 * Provides built-in converters for mapping between HTML attribute values
 * and JavaScript values.
 *
 * @example Custom Converter
 * ```ts
 * import { attr } from "@whitebox/core";
 * import {
 *   booleanConverter,
 *   nullableNumberConverter,
 *   nullableStringConverter,
 * } from "@whitebox/core/converter";
 *
 * @attr.define
 * class MyElement extends HTMLElement {
 *   @attr("label", nullableStringConverter)
 *   accessor label: string | null = null;
 *
 *   @attr("disabled", booleanConverter)
 *   accessor disabled = false;
 *
 *   @attr("count", nullableNumberConverter)
 *   accessor count: number | null = null;
 * }
 * ```
 *
 * @module
 */

export {
  booleanConverter,
  nullableNumberConverter,
  nullableStringConverter,
} from "./converter.ts";
