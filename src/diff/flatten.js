export function flattenSchema(fields, parentPath = "") {
  const map = new Map();

  function traverse(fieldList, currentPath) {
    for (const field of fieldList) {
      const fieldPath = currentPath ? `${currentPath}.${field.name}` : field.name;
      map.set(fieldPath, field);

      if (field.type === "object" && field.children && field.children.length > 0) {
        traverse(field.children, fieldPath);
      }

      if (field.type === "array" && field.items) {
        const itemField = field.items;
        const itemPath = `${fieldPath}.${itemField.name || "items"}`;
        map.set(itemPath, itemField);

        if (itemField.children && itemField.children.length > 0) {
          traverse(itemField.children, itemPath);
        }
      }
    }
  }

  traverse(fields || [], parentPath);
  return map;
}
