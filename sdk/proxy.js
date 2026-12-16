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

function isArrayIndex(prop) {
  return typeof prop === "string" && /^\d+$/.test(prop);
}

export class UsageTracker {
  constructor(targetSet = null) {
    this.recordedPaths = targetSet instanceof Set ? targetSet : new Set();
  }

  getPaths() {
    return Array.from(this.recordedPaths);
  }

  clear() {
    this.recordedPaths.clear();
  }

  createProxy(target, prefix = "") {
    if (typeof target !== "object" || target === null) {
      return target;
    }

    const tracker = this;

    return new Proxy(target, {
      get(obj, prop, receiver) {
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

        if (!isArray && prop in Object.prototype && !Object.prototype.hasOwnProperty.call(obj, prop)) {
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
    });
  }
}
