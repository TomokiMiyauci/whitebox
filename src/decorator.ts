import { Signal } from "signal-polyfill";
import { MicrotaskScheduler } from "./scheduler.ts";
import { type EffectController, effect as doEffect } from "./effect.ts";
import {
  type Converter,
  nullableStringConverter,
} from "./converter/converter.ts";

/** Registers a cleanup callback for an effect. */
export interface RegisterCleanup {
  /**
   * Registers a callback to clean up resources created during an action execution.
   *
   * @param callback The cleanup callback to execute before the next action execution or when the effect stops.
   */
  (callback: VoidFunction): void;
}

/**
 * @throws {Error}
 */
function getOrThrow<K extends WeakKey, V>(
  map: WeakMap<K, V>,
  instance: K,
  error: { new (): Error } = Error,
): V {
  if (!map.has(instance)) {
    throw new error();
  }

  return map.get(instance)!;
}

class InitError extends Error {
  override message: string = "Reactive state has not been initialized.";
}

/**
 * Makes a class accessor reactive.
 *
 * Reads of the accessor are tracked by the active effect. Setting a different
 * value schedules effects that depend on it.
 *
 * @param target The class accessor decorator target.
 * @example
 * ```ts
 * class Counter {
 *   *@reactive*
 *   accessor count = 0;
 * }
 * ```
 */
export function reactive<T extends object, U>(
  target: ClassAccessorDecoratorTarget<T, U>,
): Required<ClassAccessorDecoratorResult<T, U>> {
  const { get, set } = target;
  const map = new WeakMap<T, Signal.State<U>>();

  return {
    get(): U {
      const state = getOrThrow(map, this, InitError);
      const current = get.call(this);

      state.get();

      return current;
    },

    set(value: U): void {
      const state = getOrThrow(map, this, InitError);
      set.call(this, value);

      const current = get.call(this);

      state.set(current);
    },

    init(value): U {
      map.set(this, new Signal.State(value));

      return value;
    },
  };
}

// Keep the registry alive for as long as this module is alive.
// A FinalizationRegistry that becomes unreachable may itself be garbage collected,
// in which case its finalization callbacks will never be executed.
const registry = new FinalizationRegistry((effect: EffectController) => {
  effect.stop();
});

/**
 * Makes a class an effect that runs when its reactive dependencies change.
 *
 * The action runs once after the instance is constructed and again whenever a
 * reactive value read by the action changes.
 *
 * The effect is automatically stopped when its associated instance is
 * garbage collected.
 *
 * @param action The function to run with each constructed instance.
 * @returns A class decorator that runs and tracks the action.
 * @example
 * ```ts
 * *@effect(function (onCleanup) {
 *   this.count
 * })*
 * class Counter {
 *   *@reactive*
 *   accessor count = 0;
 * }
 * ```
 */
export function effect<C extends new (...args: any[]) => any>(
  action: (this: InstanceType<C>, onCleanup: RegisterCleanup) => void,
): (value: C) => C {
  return (value) => {
    return class extends value {
      constructor(...args: any[]) {
        super(...args);

        let cleanup: VoidFunction | undefined;

        // Use a WeakRef to avoid keeping the instance alive through the effect's
        // action closure.
        const instance = new WeakRef(this as InstanceType<C>);

        function registerCleanup(callback: VoidFunction): void {
          cleanup = callback;
        }

        const task = () => {
          const target = instance.deref();
          if (!target) return;

          cleanup?.();
          cleanup = undefined;

          action.call(target, registerCleanup);
        };

        const scheduler = new MicrotaskScheduler();
        const effect = doEffect(task, scheduler);

        // Stop the effect when the instance is garbage collected.
        // The effect must not strongly reference the instance, directly or indirectly.
        registry.register(this, effect);
      }
    };
  };
}

/**
 * Registers a class with the browser's custom element registry.
 *
 * @param name The custom element name.
 * @returns A class decorator that registers the class as a custom element.
 */
export function customElement(
  name: string,
): <T extends CustomElementConstructor>(
  value: T,
  context: ClassDecoratorContext<T>,
) => void {
  return (_, context) => {
    context.addInitializer(function (): void {
      customElements.define(name, this);
    });
  };
}

/**
 * Applies a CSS stylesheet to the component's shadow root or the document.
 *
 * If the component has a Shadow Root, the stylesheet is adopted by that root.
 * Otherwise, it is adopted by the document.
 *
 * @param stylesheet The CSS stylesheet to apply.
 * @returns A class decorator that applies the stylesheet when the element is connected to the DOM.
 */
export function style(
  stylesheet: CSSStyleSheet,
): <
  T extends new (
    ...args: any[]
  ) => HTMLElement & { connectedCallback?(): void },
>(
  value: T,
) => T {
  return (value) => {
    return class extends value {
      override connectedCallback(): void {
        super.connectedCallback?.();

        const root = this.shadowRoot ? this.shadowRoot : this.ownerDocument;

        if (!root.adoptedStyleSheets.includes(stylesheet)) {
          // Use array reassignment instead of `.push()` to maintain compatibility with
          // older browsers (e.g., Chrome < 99) and DOM test environments (like JSDOM)
          // where `adoptedStyleSheets` is treated as a frozen array.
          root.adoptedStyleSheets = [...root.adoptedStyleSheets, stylesheet];

          // TODO(miyauci): Replace if legacy browser support is dropped and test environments fully support mutable arrays.
          // root.adoptedStyleSheets.push(stylesheet)
        }
      }
    };
  };
}

/**
 * Creates a class decorator that attaches a Shadow DOM to the element.
 *
 * @param init The options used to create the shadow root.
 * @returns A class decorator that ensures the element has a shadow root.
 * @example
 * ```tsx
 * *@shadowHost()*
 * class MyButton extends HTMLElement {}
 * ```
 */
export function shadowHost(
  init: ShadowRootInit = { mode: "open" },
): <T extends new (...args: any[]) => Element>(value: T) => T {
  return (value) => {
    return class extends value {
      constructor(...args: any[]) {
        super(...args);

        if (!this.shadowRoot) {
          this.attachShadow(init);
        }
      }
    };
  };
}

/**
 * Synchronizes a class accessor with an HTML attribute using the specified converter.
 *
 * Changes to the accessor are reflected to the corresponding HTML attribute.
 *
 * This decorator must be used together with {@link attr.apply}.
 *
 * @param name The HTML attribute name.
 * @param converter The converter used to map between attribute and property values.
 * @returns An accessor decorator.
 *
 * @example
 * ```ts
 * *@attr.define*
 * class MyButton extends HTMLElement {
 *   *@attr("disabled", booleanConverter)*
 *   accessor disabled: boolean = false;
 * }
 * ```
 */
export function attr<T>(
  name: Lowercase<string>,
  converter: Converter<T>,
): <U extends HTMLElement>(
  target: ClassAccessorDecoratorTarget<U, T>,
  context: ClassAccessorDecoratorContext<U>,
) => ClassAccessorDecoratorResult<U, T>;
/**
 * Synchronizes a class accessor with an HTML attribute using the {@link nullableStringConverter}.
 *
 * Changes to the accessor are reflected to the corresponding HTML attribute.
 *
 * This decorator must be used together with {@link attr.apply}.
 * The accessor must be initialized with `null`.
 *
 * @param name The HTML attribute name.
 * @returns An accessor decorator.
 *
 * @example
 * ```ts
 * *@attr.define*
 * class MyButton extends HTMLElement {
 *   *@attr("label")*
 *   accessor label: string | null = null;
 * }
 * ```
 */
export function attr(
  name: Lowercase<string>,
): <U extends HTMLElement>(
  target: ClassAccessorDecoratorTarget<U, unknown>,
  context: ClassAccessorDecoratorContext<U>,
) => ClassAccessorDecoratorResult<U, string | null>;
export function attr(
  name: Lowercase<string>,
  converter: Converter<unknown> = nullableStringConverter,
): (
  target: ClassAccessorDecoratorTarget<unknown, unknown>,
  context: ClassAccessorDecoratorContext<unknown>,
) => ClassAccessorDecoratorResult<HTMLElement, unknown> {
  return (target, context) => {
    const { metadata, name: propName } = context;
    const { set } = target;

    assertMetadata(metadata);

    const store = getOrInsertStore(metadata);

    store.set(name, [propName, converter]);

    context.addInitializer(function () {
      if (!isProvided(metadata)) {
        throw new Error(
          `The @attr.define decorator must be applied to the class containing the "${name}" accessor.`,
        );
      }
    });

    return {
      set(value) {
        set.call(this, value);

        const converted = converter.toAttribute(value);

        // Reflect property changes to the HTML attribute.
        if (this.getAttribute(name) !== converted) {
          try {
            reflect(metadata, this);

            if (converted === null) {
              this.removeAttribute(name);
            } else {
              this.setAttribute(name, converted);
            }
          } finally {
            unreflect(metadata, this);
          }
        }
      },
      init(value) {
        const init = converter.toProperty(null);

        if (init !== value) {
          throw new TypeError(
            `The "${String(propName)}" accessor decorated with @attr must be initialized with ${JSON.stringify(init)}.`,
          );
        }

        return value;
      },
    };
  };
}

const attrSymbol = Symbol("attr");
const attrContainerSymbol = Symbol("attr.container");
const attrReflecting = Symbol("attr.reflecting");

function getOrInsertStore(
  metadata: DecoratorMetadataObject,
): Map<string, [PropertyKey, Converter<unknown>]> {
  if (attrSymbol in metadata) {
    return metadata[attrSymbol] as Map<
      string,
      [PropertyKey, Converter<unknown>]
    >;
  }

  const store = new Map();

  metadata[attrSymbol] = store;

  return store;
}

interface ReflectingSet extends WeakSet<object> {}

function isReflecting(
  metadata: DecoratorMetadataObject,
  instance: object,
): boolean {
  if (attrReflecting in metadata) {
    const map = metadata[attrReflecting] as ReflectingSet;

    return map.has(instance);
  }

  return false;
}

function reflect(metadata: DecoratorMetadataObject, instance: object): void {
  if (attrReflecting in metadata) {
    const map = metadata[attrReflecting] as ReflectingSet;

    map.add(instance);
  } else {
    metadata[attrReflecting] = new WeakSet([instance]);
  }
}

function unreflect(metadata: DecoratorMetadataObject, instance: object): void {
  if (attrReflecting in metadata) {
    const map = metadata[attrReflecting] as ReflectingSet;

    map.delete(instance);
  }
}

/**
 * @throws {Error} If no attribute store exists in the metadata.
 */
function getStore(
  metadata: DecoratorMetadataObject,
  message: string,
): ReadonlyMap<string, [PropertyKey, Converter<unknown>]> {
  if (attrSymbol in metadata) {
    return metadata[attrSymbol] as Map<
      string,
      [PropertyKey, Converter<unknown>]
    >;
  }

  throw new Error(message);
}

function setProvided(metadata: DecoratorMetadataObject): void {
  metadata[attrContainerSymbol] = true;
}

function isProvided(metadata: DecoratorMetadataObject): boolean {
  return attrContainerSymbol in metadata;
}

export interface WebComponent {
  attributeChangedCallback?(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void;
}

/**
 * Enables attribute observation and property synchronization for
 * accessors decorated with `@attr`.
 *
 * Existing observed attributes are preserved.
 *
 * @example
 * ```ts
 * *@attr.define*
 * class MyButton extends HTMLElement {
 *   *@attr("label")*
 *   accessor label: string | null = null;
 * }
 * ```
 */
function defineAttr<
  T extends CustomElementConstructor & {
    new (...args: any[]): WebComponent;
    readonly observedAttributes?: readonly string[];
  },
>(target: T, context: ClassDecoratorContext): T {
  const { metadata } = context;

  assertMetadata(metadata);

  setProvided(metadata);

  const store = getStore(
    metadata,
    "@attr.define requires at least one accessor decorated with @attr.",
  );

  const observedAttributes = new Set(store.keys());

  for (const attribute of target.observedAttributes ?? []) {
    observedAttributes.add(attribute);
  }

  return class extends target {
    static override observedAttributes = [...observedAttributes];

    override attributeChangedCallback(
      name: string,
      oldValue: string | null,
      newValue: string | null,
    ): void {
      super.attributeChangedCallback?.(name, oldValue, newValue);

      if (isReflecting(metadata, this)) return;

      const item = store.get(name);

      if (item !== undefined) {
        const [propName, converter] = item;

        const current = Reflect.get(this, propName);
        const converted = converter.toProperty(newValue);

        if (current !== converted) {
          Reflect.set(this, propName, converted);
        }
      }
    }
  };
}

/**
 * Provides attribute observation and property synchronization
 * for accessors decorated with `@attr`.
 *
 * @example
 * ```ts
 * *@attr.define*
 * class MyButton extends HTMLElement {}
 * ```
 */
attr.define = defineAttr;

/**
 * @throws {Error} If decorator metadata is unavailable.
 */
function assertMetadata(
  metadata: DecoratorMetadata,
): asserts metadata is DecoratorMetadataObject {
  if (!metadata) throw new Error("Decorator metadata is required.");
}
