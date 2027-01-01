import { describe, expect, mock, it, spyOn, type Mock } from "bun:test";
import { effect, reactive, attr, style, shadowHost } from "./decorator.ts";
import { Signal } from "signal-polyfill";
import { Effect } from "./effect.ts";
import { booleanConverter, nullableNumberConverter } from "./converter/mod.ts";
import { JSDOM } from "jsdom";

const flush = () => Promise.resolve();

async function collectGarbage(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    Bun.gc(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

describe("effect", () => {
  it("should run once after instance construction", () => {
    const action = mock();

    @effect(function () {
      action(this.count);
    })
    class Counter {
      @reactive accessor count = 0;
    }

    new Counter();

    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenLastCalledWith(0);
  });

  it("should rerun when a dependency changes", async () => {
    const action = mock();

    @effect(function () {
      action(this.count);
    })
    class Counter {
      @reactive accessor count = 0;
    }

    const counter = new Counter();

    counter.count = 1;

    expect(action).toHaveBeenCalledTimes(1);

    await flush();

    expect(action).toHaveBeenCalledTimes(2);
    expect(action).toHaveBeenLastCalledWith(1);
  });

  it("should not rerun when a dependency does not change", async () => {
    const action = mock();

    @effect(function () {
      action(this.count);
    })
    class Counter {
      @reactive accessor count = 0;
    }

    const counter = new Counter();

    counter.count = 0;
    await flush();

    expect(action).toHaveBeenCalledTimes(1);
  });

  it("should track only dependencies accessed during the latest execution", async () => {
    const action = mock();

    @effect(function () {
      switch (this.selected) {
        case 0:
          action(this.first);
          break;
        case 1:
          action(this.second);
          break;
        case 2:
          action(this.third);
          break;
      }
    })
    class Counter {
      @reactive accessor selected = 0;
      @reactive accessor first = 10;
      @reactive accessor second = 20;
      @reactive accessor third = 30;
    }

    const counter = new Counter();

    const expectAction = (calls: number, value: number) => {
      expect(action).toHaveBeenCalledTimes(calls);
      expect(action).toHaveBeenLastCalledWith(value);
    };

    expectAction(1, 10);

    // Switch to second
    counter.selected = 1;
    await flush();
    expectAction(2, 20);

    // The previous dependency is no longer tracked
    counter.first = 11;
    await flush();
    expectAction(2, 20);

    // The current dependency is tracked
    counter.second = 21;
    await flush();
    expectAction(3, 21);

    // Switch to third
    counter.selected = 2;
    await flush();
    expectAction(4, 30);

    counter.second = 22;
    await flush();
    expectAction(4, 30);

    counter.third = 31;
    await flush();
    expectAction(5, 31);

    // Switch back to first
    counter.selected = 0;
    await flush();
    expectAction(6, 11);

    counter.third = 32;
    await flush();
    expectAction(6, 11);

    counter.first = 12;
    await flush();
    expectAction(7, 12);
  });

  it("should run cleanup before rerunning", async () => {
    const events: string[] = [];

    @effect(function (onCleanup) {
      events.push(`run:${this.count}`);
      onCleanup(() => events.push("cleanup"));
    })
    class Counter {
      @reactive accessor count = 0;
    }

    const counter = new Counter();

    expect(events).toEqual(["run:0"]);

    counter.count = 1;

    expect(events).toEqual(["run:0"]);

    await flush();

    expect(events).toEqual(["run:0", "cleanup", "run:1"]);
  });

  it("should maintain independent effects for each instance", async () => {
    const action = mock();

    @effect(function () {
      action(this.count);
    })
    class Counter {
      @reactive accessor count = 0;
    }

    const first = new Counter();
    const second = new Counter();

    expect(action.mock.calls).toEqual([[0], [0]]);

    first.count = 1;
    await flush();

    expect(action.mock.calls).toEqual([[0], [0], [1]]);

    second.count = 2;
    await flush();

    expect(action.mock.calls).toEqual([[0], [0], [1], [2]]);
  });

  it("stops the effect when the instance is garbage collected", async () => {
    const state = new Signal.State(0);
    const action = mock();

    const createInstance = (): WeakRef<object> => {
      @effect(() => {
        state.get();
        action();
      })
      class A {}

      const instance = new A();

      return new WeakRef(instance);
    };

    const instance = createInstance();

    // Initial execution.
    expect(action).toHaveBeenCalledTimes(1);

    await collectGarbage();

    // The instance should have been garbage collected.
    expect(instance.deref()).toBeUndefined();

    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    // The effect should no longer react to signal changes.
    state.set(1);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(action).toHaveBeenCalledTimes(1);
  });

  it("should stop the effect when the instance is garbage collected", async () => {
    const stop = spyOn(Effect.prototype, "stop");

    const createInstance = (): WeakRef<object> => {
      @effect(() => {})
      class A {}

      const instance = new A();

      return new WeakRef(instance);
    };

    try {
      const instance = createInstance();

      await collectGarbage();

      // The instance should have been garbage collected.
      expect(instance.deref()).toBeUndefined();

      // The effect should have been stopped.
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      stop.mockRestore();
    }
  });
});

describe("reactive", () => {
  describe("decorator", () => {
    it("should preserve the initial value", () => {
      class Counter {
        @reactive accessor count = 10;
      }

      const counter = new Counter();

      expect(counter.count).toBe(10);
    });

    it("should return the updated value", () => {
      class Counter {
        @reactive accessor count = 0;
      }

      const counter = new Counter();

      counter.count = 10;

      expect(counter.count).toBe(10);
    });

    it("should maintain independent state for each instance", () => {
      class Counter {
        @reactive accessor count = 0;
      }

      const first = new Counter();
      const second = new Counter();

      first.count = 10;

      expect(first.count).toBe(10);
      expect(second.count).toBe(0);
    });

    it("should support multiple reactive accessors", () => {
      class Counter {
        @reactive accessor count = 0;
        @reactive accessor name = "counter";
      }

      const counter = new Counter();

      counter.count = 10;
      counter.name = "updated";

      expect(counter.count).toBe(10);
      expect(counter.name).toBe("updated");
    });

    it("should track dependencies", () => {
      class Counter {
        @reactive accessor count = 0;
      }

      const counter = new Counter();
      const computed = new Signal.Computed(() => counter.count * 2);

      expect(computed.get()).toBe(0);

      counter.count = 10;

      expect(computed.get()).toBe(20);

      counter.count = 10;

      expect(computed.get()).toBe(20);

      counter.count = 20;

      expect(computed.get()).toBe(40);
    });
  });

  describe("direct invocation", () => {
    interface Value {
      value: number;
    }

    it("should preserve the original setter behavior", () => {
      const target = {
        get(): number {
          return this.value;
        },

        set(value: number): void {
          this.value = value * 2;
        },
      } satisfies ClassAccessorDecoratorTarget<Value, number>;

      const result = reactive(target);
      const instance = { value: 0 } satisfies Value;

      const init = result.init.call(instance, 1);

      expect(init).toBe(1);

      result.set.call(instance, 5);

      expect(instance.value).toBe(10);
      expect(result.get.call(instance)).toBe(10);
    });

    it("should maintain independent state for each instance", () => {
      const target = {
        get(): number {
          return this.value;
        },

        set(value: number): void {
          this.value = value;
        },
      } satisfies ClassAccessorDecoratorTarget<Value, number>;

      const result = reactive(target);
      const first = { value: 0 } satisfies Value;
      const second = { value: 0 } satisfies Value;

      result.init.call(first, 0);
      result.init.call(second, 0);

      result.set.call(first, 10);

      expect(result.get.call(first)).toBe(10);
      expect(result.get.call(second)).toBe(0);

      result.set!.call(second, 5);

      expect(result.get.call(first)).toBe(10);
      expect(result.get.call(second)).toBe(5);
    });

    it("should notify dependencies with the original setter behavior", () => {
      const target = {
        get(): number {
          return this.value;
        },

        set(value: number): void {
          this.value = value * 2;
        },
      } satisfies ClassAccessorDecoratorTarget<Value, number>;

      const result = reactive(target);
      const instance = { value: 0 } satisfies Value;

      instance.value = result.init.call(instance, 1);

      const computed = new Signal.Computed(() => result.get.call(instance));

      expect(computed.get()).toBe(1);

      result.set.call(instance, 5);

      expect(instance.value).toBe(10);
      expect(computed.get()).toBe(10);
    });

    it("should throw when get is called before initialization", () => {
      let getCalls = 0;

      const target = {
        get(): number {
          getCalls++;
          return this.value;
        },

        set(value: number): void {
          this.value = value;
        },
      } satisfies ClassAccessorDecoratorTarget<Value, number>;

      const result = reactive(target);
      const instance = { value: 0 } satisfies Value;

      expect(() => result.get.call(instance)).toThrow(Error);

      expect(getCalls).toBe(0);
    });

    it("should throw when set is called before initialization", () => {
      let getCalls = 0;
      let setCalls = 0;

      const target = {
        get(): number {
          getCalls++;
          return this.value;
        },

        set(value: number): void {
          setCalls++;
          this.value = value;
        },
      } satisfies ClassAccessorDecoratorTarget<Value, number>;

      const result = reactive(target);
      const instance = { value: 0 } satisfies Value;

      expect(() => result.set.call(instance, 10)).toThrow(Error);

      expect(getCalls).toBe(0);
      expect(setCalls).toBe(0);
    });
  });
});

// class MockElement {
//   value: string | null;

//   constructor(value: string | null = null) {
//     this.value = value;
//   }

//   #attributes = new Map<string, string>();

//   getAttribute(name: string): string | null {
//     return this.#attributes.get(name) ?? null;
//   }

//   setAttribute(name: string, value: string): void {
//     this.#attributes.set(name, value);
//   }

//   removeAttribute(name: string): void {
//     this.#attributes.delete(name);
//   }

//   hasAttribute(name: string): boolean {
//     return this.#attributes.has(name);
//   }
// }

// interface MockElement extends Element {}

describe("attr", () => {
  // class MockContext<
  //   This = unknown,
  //   Value = unknown,
  // > implements ClassAccessorDecoratorContext<This, Value> {
  //   constructor(public name: string | symbol) {}
  // }

  // interface MockContext<
  //   This = unknown,
  //   Value = unknown,
  // > extends ClassAccessorDecoratorContext<This, Value> {}

  // interface Instance extends Element {
  //   value: string | null;
  // }

  // function createTarget(): ClassAccessorDecoratorTarget<
  //   Instance,
  //   string | null
  // > {
  //   return {
  //     get(): string | null {
  //       return this.value;
  //     },
  //     set(value) {
  //       this.value = value;
  //     },
  //   };
  // }

  // const defaultValue = "default";

  // it("returns the default value when the attribute is absent", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);

  //   expect(result.get.call(element)).toBe(defaultValue);
  // });

  // it("returns the attribute value when the attribute is present", () => {
  //   const target = createTarget();
  //   const key = "label";
  //   const result = attr(target, new MockContext(key));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   element.setAttribute(key, "current");

  //   expect(result.get.call(element)).toBe("current");
  // });

  // it("reflects external attribute changes", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);

  //   element.setAttribute("label", "first");
  //   expect(result.get.call(element)).toBe("first");

  //   element.setAttribute("label", "second");
  //   expect(result.get.call(element)).toBe("second");
  // });

  // it("returns the default value when the attribute is externally removed", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   element.setAttribute("label", "current");
  //   element.removeAttribute("label");

  //   expect(result.get.call(element)).toBe(defaultValue);
  // });

  // it("returns an empty string when the attribute is empty", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   element.setAttribute("label", "");

  //   expect(result.get.call(element)).toBe("");
  // });

  // it("sets the corresponding attribute", () => {
  //   const target = createTarget();
  //   const key = "label";
  //   const result = attr(target, new MockContext(key));
  //   const element = new MockElement();

  //   result.init.call(element, element.value);

  //   const value = "current";

  //   result.set.call(element, value);

  //   expect(element.getAttribute(key)).toBe(value);
  // });

  // it("removes the attribute when set to null", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement();

  //   result.init.call(element, element.value);
  //   element.setAttribute("label", "current");

  //   result.set.call(element, null);

  //   expect(element.hasAttribute("label")).toBe(false);
  // });

  // it("returns the default value after the attribute is removed", () => {
  //   const target = createTarget();
  //   const element = new MockElement(defaultValue);
  //   const result = attr(target, new MockContext("label"));

  //   result.init.call(element, element.value);

  //   result.set.call(element, "current");
  //   expect(result.get.call(element)).toBe("current");

  //   result.set.call(element, null);

  //   expect(result.get.call(element)).toBe(defaultValue);
  // });

  // it("calls the original getter when the attribute is absent", () => {
  //   const key = "label";
  //   const target = createTarget();
  //   const get = mock(target.get);
  //   const result = attr({ ...target, get }, new MockContext(key));
  //   const element = new MockElement();

  //   result.init.call(element, element.value);

  //   expect(result.get.call(element)).toBe(null);
  //   expect(element.hasAttribute(key)).toBeFalse();
  //   expect(get).toHaveBeenCalledOnce();
  // });

  // it("calls the original getter when the attribute is present", () => {
  //   const key = "label";
  //   const target = createTarget();
  //   const get = mock(target.get);
  //   const result = attr({ ...target, get }, new MockContext(key));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   element.setAttribute(key, "current");

  //   expect(result.get.call(element)).toBe("current");
  //   expect(get).toHaveBeenCalledOnce();
  // });

  // it("calls the original setter with the provided value", () => {
  //   const target = createTarget();
  //   const set = mock(target.set);
  //   const result = attr({ ...target, set }, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   result.set.call(element, "current");

  //   expect(set).toHaveBeenCalledOnce();
  //   expect(set).toHaveBeenCalledWith("current");
  // });

  // it("reflects the value returned by the original getter", () => {
  //   const target = createTarget();

  //   const result = attr(
  //     {
  //       get: target.get,
  //       set(value) {
  //         this.value = value === null ? null : `label: ${value}`;
  //       },
  //     },
  //     new MockContext("label"),
  //   );

  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);
  //   result.set.call(element, "current");

  //   expect(element.getAttribute("label")).toBe("label: current");
  // });

  // it("returns the default value instead of the current accessor value", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);

  //   element.value = "custom";

  //   expect(result.get.call(element)).toBe(defaultValue);
  // });

  // it("preserves the default value after multiple attribute updates", () => {
  //   const target = createTarget();
  //   const result = attr(target, new MockContext("label"));
  //   const element = new MockElement(defaultValue);

  //   result.init.call(element, element.value);

  //   result.set.call(element, "first");
  //   result.set.call(element, "second");

  //   expect(result.get.call(element)).toBe("second");

  //   result.set.call(element, null);

  //   expect(result.get.call(element)).toBe(defaultValue);
  // });

  // it("throws when the accessor name is a symbol", () => {
  //   expect(() => attr(createTarget(), new MockContext(Symbol()))).toThrow(
  //     TypeError,
  //   );
  // });

  describe("decorator", () => {
    it("throws if the class is not decorated with attr.apply", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("my-test", Test);

      expect(() => new Test()).toThrow(
        `The @attr.define decorator must be applied to the class containing the "label" accessor.`,
      );
    });

    it("throws if no property is decorated with attr", () => {
      const {
        window: { HTMLElement },
      } = new JSDOM();

      expect(() => {
        @attr.define
        /* eslint-disable @typescript-eslint/no-unused-vars */
        // @ts-expect-error not using prototype itself
        class Test extends HTMLElement {
          accessor label: string | null = null;
        }
      }).toThrow(
        "@attr.define requires at least one accessor decorated with @attr.",
      );
    });

    it("throws if the initial value is not null", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = "";
      }
      customElements.define("my-test", Test);

      expect(() => new Test()).toThrow(
        'The "label" accessor decorated with @attr must be initialized with null.',
      );
    });

    it("initializes the property with null", () => {
      const {
        window: { HTMLElement, customElements, document },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("test-element", Test);

      const element = document.createElement("test-element") as Test;

      expect(element.label).toBe(null);
    });

    it("updates the property when the attr is set", () => {
      const {
        window: { HTMLElement, customElements, document },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("test-element", Test);

      const element = document.createElement("test-element") as Test;

      element.setAttribute("label", "hello");

      expect(element.label).toBe("hello");
      expect(element.getAttribute("label")).toBe("hello");
    });

    it("reflects property changes to the attribute", () => {
      const {
        window: { HTMLElement, customElements, document },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("test-element", Test);

      const element = document.createElement("test-element") as Test;

      element.label = "hello";

      expect(element.label).toBe("hello");
      expect(element.getAttribute("label")).toBe("hello");
    });

    it("should not invoke the setter via attributeChangedCallback when reflecting a property", () => {
      function spyAccessor(fn: Mock<(...args: unknown[]) => unknown>) {
        return (
          target: ClassAccessorDecoratorTarget<unknown, unknown>,
        ): ClassAccessorDecoratorResult<unknown, any> => ({
          get: target.get,
          set(value) {
            fn();
            target.set.call(this, value);
          },
        });
      }

      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      const setter = mock();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        @spyAccessor(setter)
        accessor label: string | null = null;
      }
      customElements.define("my-test", Test);

      const element = new Test();

      element.label = "";

      expect(setter).toBeCalledTimes(1);
    });

    it("removes the attribute when the property is set to null", () => {
      const {
        window: { HTMLElement, customElements, document },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("test-element", Test);

      const element = document.createElement("test-element") as Test;

      element.label = "hello";
      element.label = null;

      expect(element.label).toBe(null);
      expect(element.hasAttribute("label")).toBeFalse();
    });

    it("resets the property to null when the attribute is removed", () => {
      const {
        window: { HTMLElement, customElements, document },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("test-element", Test);

      const element = document.createElement("test-element") as Test;

      element.label = "hello";
      element.removeAttribute("label");

      expect<string | null>(element.label).toBe(null);
      expect(element.hasAttribute("label")).toBeFalse();
    });

    it("maintains independent default values across instances", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class MyElement extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;
      }
      customElements.define("my-element", MyElement);

      const first = new MyElement();
      const second = new MyElement();

      first.label = "first";

      expect(first.label).toBe("first");
      expect(second.label).toBe(null);
    });

    it("supports multiple accessors independently", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class MyElement extends HTMLElement {
        @attr("label")
        accessor label: string | null = null;

        @attr("name")
        accessor name: string | null = null;
      }
      customElements.define("my-element", MyElement);

      const element = new MyElement();

      element.label = "next label";

      expect(element.label).toBe("next label");
      expect(element.name).toBe(null);

      expect(element.getAttribute("label")).toBe("next label");
      expect(element.getAttribute("name")).toBeNull();
    });

    it("synchronizes property changes from normalized HTML attributes", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class MyElement extends HTMLElement {
        @attr("foobar")
        accessor fooBar: string | null = null;
      }
      customElements.define("my-element", MyElement);

      const element = new MyElement();

      expect(element.fooBar).toBeNull();

      element.setAttribute("fooBar", "first");

      expect(element.getAttribute("fooBar")).toBe("first");
      expect(element.fooBar).toBe("first");
    });

    it("reflects normalized property changes to HTML attributes", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class MyElement extends HTMLElement {
        @attr("foobar")
        accessor fooBar: string | null = null;
      }
      customElements.define("my-element", MyElement);

      const element = new MyElement();

      expect(element.fooBar).toBeNull();

      element.fooBar = "first";

      expect(element.getAttribute("fooBar")).toBe("first");
      expect(element.fooBar).toBe("first");
    });

    it("converts attribute values to property values", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("count", nullableNumberConverter)
        accessor count: number | null = null;
      }

      customElements.define("converter-to-property", Test);

      const element = new Test();

      element.setAttribute("count", "42");

      expect(element.count).toBe(42);
    });

    it("converts property values to attribute values", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("count", nullableNumberConverter)
        accessor count: number | null = null;
      }

      customElements.define("converter-to-attribute", Test);

      const element = new Test();

      element.count = 42;

      expect(element.getAttribute("count")).toBe("42");
    });

    it("synchronizes boolean properties with attribute presence", () => {
      const {
        window: { HTMLElement, customElements },
      } = new JSDOM();

      @attr.define
      class Test extends HTMLElement {
        @attr("disabled", booleanConverter)
        accessor disabled = false;
      }

      customElements.define("converter-boolean", Test);

      const element = new Test();

      expect(element.disabled).toBeFalse();

      element.setAttribute("disabled", "");
      expect(element.disabled).toBeTrue();

      element.setAttribute("disabled", "false");
      expect(element.disabled).toBeTrue();

      element.disabled = false;

      expect(element.disabled).toBeFalse();
      expect(element.hasAttribute("disabled")).toBeFalse();

      element.disabled = true;

      expect(element.disabled).toBeTrue();
      expect(element.getAttribute("disabled")).toBe("");
    });
  });
});

describe("reactive + attr", () => {
  const {
    window: { HTMLElement, customElements },
  } = new JSDOM();

  @attr.define
  class ReactiveAttrElement extends HTMLElement {
    @reactive
    @attr("label")
    accessor label: string | null = null;
  }

  customElements.define("reactive-attr-element", ReactiveAttrElement);

  @attr.define
  class AttrReactiveElement extends HTMLElement {
    @attr("label")
    @reactive
    accessor label: string | null = null;
  }

  customElements.define("attr-reactive-element", AttrReactiveElement);

  describe("@reactive @attr", () => {
    it("returns default null value", () => {
      const element = new ReactiveAttrElement();

      expect(element.label).toBe(null);
    });

    it("returns the attribute value when present", () => {
      const element = new ReactiveAttrElement();

      element.setAttribute("label", "external");

      expect(element.label).toBe("external");
    });

    it("reflects property changes to the attribute", () => {
      const element = new ReactiveAttrElement();

      element.label = "updated";

      expect(element.getAttribute("label")).toBe("updated");
      expect(element.label).toBe("updated");
    });

    it("removes the attribute when set to null", () => {
      const element = new ReactiveAttrElement();

      element.label = null;

      expect(element.hasAttribute("label")).toBe(false);
      expect(element.label).toBe(null);
    });

    it("tracks reads through the attr decorator", () => {
      const element = new ReactiveAttrElement();
      const computed = new Signal.Computed(() => element.label);

      expect(computed.get()).toBe(null);

      element.label = "updated";

      expect(computed.get()).toBe("updated");
    });
  });

  describe("@attr @reactive", () => {
    it("returns the default value when the attribute is absent", () => {
      const element = new AttrReactiveElement();

      expect(element.label).toBe(null);
    });

    it("returns the attribute value when present", () => {
      const element = new AttrReactiveElement();

      element.setAttribute("label", "external");

      expect(element.label).toBe("external");
    });

    it("reflects property changes to the attribute", () => {
      const element = new AttrReactiveElement();

      element.label = "updated";

      expect(element.getAttribute("label")).toBe("updated");
      expect(element.label).toBe("updated");
    });

    it("removes the attribute when set to null", () => {
      const element = new AttrReactiveElement();

      element.label = null;

      expect(element.hasAttribute("label")).toBe(false);
      expect(element.label).toBe(null);
    });

    it("tracks reads through the reactive decorator", () => {
      const element = new AttrReactiveElement();
      const computed = new Signal.Computed(() => element.label);

      expect(computed.get()).toBe(null);

      element.label = "updated";

      expect(computed.get()).toBe("updated");
    });
  });
});

describe("style", () => {
  it("should adopt the stylesheet to the document", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    document.body.append(document.createElement("my-button"));

    expect(document.adoptedStyleSheets).toEqual([css]);
  });

  it("should adopt the stylesheet to the shadow root", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {
      constructor() {
        super();

        this.attachShadow({ mode: "open" });
      }
    }

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");
    document.body.append(element);

    expect(element.shadowRoot?.adoptedStyleSheets).toEqual([css]);
    expect(document.adoptedStyleSheets).toEqual([]);
  });

  it("should preserve existing stylesheets", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const existing = new CSSStyleSheet();
    const css = new CSSStyleSheet();

    document.adoptedStyleSheets = [existing];

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    document.body.append(document.createElement("my-button"));

    expect(document.adoptedStyleSheets).toEqual([existing, css]);
  });

  it("should not adopt the same stylesheet twice", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");

    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css]);

    element.remove();
    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css]);
  });

  it("should call the superclass connectedCallback", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();
    const connectedCallback = mock();

    class Base extends HTMLElement {
      connectedCallback() {
        connectedCallback();
      }
    }

    @style(css)
    class Test extends Base {}

    customElements.define("my-button", Test);

    document.body.append(document.createElement("my-button"));

    expect(connectedCallback).toHaveBeenCalledOnce();
  });

  it("should adopt the stylesheet after being connected to the DOM", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    expect(document.adoptedStyleSheets).toEqual([]);

    const element = document.createElement("my-button");

    expect(document.adoptedStyleSheets).toEqual([]);

    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css]);
  });

  it("should adopt the stylesheet again after being reconnected", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");

    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css]);

    element.remove();
    document.adoptedStyleSheets = [];

    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css]);
  });

  it("should adopt nly once per document", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");
    const element2 = document.createElement("my-button");

    document.body.append(element);
    document.body.append(element2);

    expect(document.adoptedStyleSheets).toEqual([css]);
  });

  it("should adopt the stylesheet to each shadow root", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();

    @style(css)
    class Test extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" });
      }
    }

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");
    const element2 = document.createElement("my-button");

    document.body.append(element);
    document.body.append(element2);

    expect(element.shadowRoot?.adoptedStyleSheets).toEqual([css]);
    expect(element2.shadowRoot?.adoptedStyleSheets).toEqual([css]);
  });

  it("should accept multiple stylesheets", () => {
    const { window } = new JSDOM("<html><body></body></html>");
    const { CSSStyleSheet, HTMLElement, document, customElements } = window;

    const css = new CSSStyleSheet();
    const css2 = new CSSStyleSheet();

    @style(css2)
    @style(css)
    class Test extends HTMLElement {}

    customElements.define("my-button", Test);

    const element = document.createElement("my-button");

    document.body.append(element);

    expect(document.adoptedStyleSheets).toEqual([css, css2]);
  });
});

describe("shadowHost", () => {
  it("attaches an open shadow root by default", () => {
    const {
      window: { HTMLElement, customElements },
    } = new JSDOM();

    @shadowHost()
    class MyElement extends HTMLElement {}

    customElements.define("my-element", MyElement);

    const element = new MyElement();

    expect(element.shadowRoot).not.toBeNull();
    expect(element.shadowRoot?.mode).toBe("open");
  });

  it("uses the specified ShadowRootInit", () => {
    const {
      window: { HTMLElement, customElements },
    } = new JSDOM();

    @shadowHost({ mode: "closed" })
    class MyElement extends HTMLElement {}

    customElements.define("my-element", MyElement);

    const element = new MyElement();

    expect(element.shadowRoot).toBeNull();
  });

  it("preserves the original class inheritance", () => {
    const {
      window: { HTMLElement, customElements },
    } = new JSDOM();

    class BaseElement extends HTMLElement {}

    @shadowHost()
    class MyElement extends BaseElement {}

    customElements.define("my-element", MyElement);

    const element = new MyElement();

    expect(element).toBeInstanceOf(MyElement);
    expect(element).toBeInstanceOf(BaseElement);
    expect(element).toBeInstanceOf(HTMLElement);
  });
});
