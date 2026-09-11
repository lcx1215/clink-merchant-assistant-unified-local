export function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const offset = (page - 1) * pageSize;

  return rows.slice(offset, offset + pageSize);
}
