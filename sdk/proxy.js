export class UsageTracker {
  constructor() {
    this.recordedPaths = new Set();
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
        if (typeof prop === "symbol" || prop.startsWith("__") || prop === "toJSON" || prop === "then") {
          return Reflect.get(obj, prop, receiver);
        }

        const currentPath = prefix ? `${prefix}.${String(prop)}` : String(prop);
        tracker.recordedPaths.add(currentPath);

        const val = Reflect.get(obj, prop, receiver);

        if (typeof val === "object" && val !== null) {
          return tracker.createProxy(val, currentPath);
        }

        return val;
      },
    });
  }
}
