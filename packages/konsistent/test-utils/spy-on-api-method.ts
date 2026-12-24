import { vi } from "vitest";

/**
 * The TypeScript API exposes its methods as getters that cache a bound function
 * on the instance on first access, so `vi.spyOn(prototype, name)` cannot
 * intercept them. This spies on the getter instead and drops the cached function
 * again after every call, so later calls keep going through the spy.
 */
export function spyOnApiMethod<T extends object, K extends keyof T & string>({
  prototype,
  name,
}: {
  prototype: T;
  name: K;
}) {
  const getter = Object.getOwnPropertyDescriptor(prototype, name)?.get;
  if (!getter) {
    throw new Error(`Expected "${name}" to be a getter`);
  }
  // biome-ignore lint/suspicious/noExplicitAny: forwards any API method signature.
  const spy = vi.fn(function forward(this: T, ...args: any[]) {
    const method = getter.call(this);
    Reflect.deleteProperty(this, name);
    return method(...args);
  });
  // biome-ignore lint/suspicious/noExplicitAny: `vi.spyOn` types cannot express a generic accessor key.
  vi.spyOn(prototype as any, name, "get").mockReturnValue(spy);
  return spy;
}
