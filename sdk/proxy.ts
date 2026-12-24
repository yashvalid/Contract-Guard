const IGNORED_PROPS = new Set([
  "toJSON",
  "then",
  "catch",
  "finally",
  "constructor",
  "valueOf",
  "toString",
  "inspect",
]);

function isArrayIndex(prop: string): boolean {
  return /^\d+$/.test(prop);
}

const NODE_INSPECT_CUSTOM = Symbol.for("nodejs.util.inspect.custom");

export class UsageTracker {
  recordedPaths: Set<string>;

  constructor(targetSet: Set<string> | null = null) {
    this.recordedPaths = targetSet instanceof Set ? targetSet : new Set();
  }

  getPaths(): string[] {
    return Array.from(this.recordedPaths);
  }

  clear(): void {
    this.recordedPaths.clear();
  }

  createProxy<T>(target: T, prefix = ""): T {
    if (typeof target !== "object" || target === null) {
      return target;
    }

    const tracker = this;

    return new Proxy(target as object, {
      get(obj: Record<string | symbol, unknown>, prop: string | symbol, receiver: unknown) {
        // Bypass tracking for JSON.stringify / Node console.log inspection so serializing
        // or logging a tracked response doesn't falsely mark every untouched field as used.
        if (prop === "toJSON" && !Object.prototype.hasOwnProperty.call(obj, "toJSON")) {
          return () => obj;
        }
        if (prop === NODE_INSPECT_CUSTOM && !Object.prototype.hasOwnProperty.call(obj, prop)) {
          return () => obj;
        }

        if (
          typeof prop === "symbol" ||
          IGNORED_PROPS.has(prop) ||
          prop.startsWith("__")
        ) {
          return Reflect.get(obj, prop, receiver);
        }

        const isArray = Array.isArray(obj);
        if (isArray && (prop === "length" || prop in Array.prototype)) {
          const value = Reflect.get(obj, prop, receiver);
          return typeof value === "function" ? value.bind(receiver) : value;
        }

        if (
          !isArray &&
          prop in Object.prototype &&
          !Object.prototype.hasOwnProperty.call(obj, prop)
        ) {
          return Reflect.get(obj, prop, receiver);
        }

        const segment = isArray && isArrayIndex(prop) ? "items" : String(prop);
        const currentPath = prefix ? `${prefix}.${segment}` : segment;

        const val = Reflect.get(obj, prop, receiver);

        if (typeof val === "object" && val !== null && !(val instanceof Date)) {
          if (Array.isArray(val) && val.length === 0) {
            tracker.recordedPaths.add(currentPath);
          } else if (!Array.isArray(val) && Object.keys(val).length === 0) {
            tracker.recordedPaths.add(currentPath);
          }
          return tracker.createProxy(val, currentPath);
        }

        tracker.recordedPaths.add(currentPath);
        return val;
      },
    }) as T;
  }
}
