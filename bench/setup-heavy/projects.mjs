export function projectName(value) {
  const name = value.trim().replace(/\s+/gu, ' ');
  if (name.length < 1 || name.length > 100) return null;
  return name;
}

export function searchPattern(value) {
  return `%${value.trim().replace(/[\\%_]/gu, '\\$&')}%`;
}
