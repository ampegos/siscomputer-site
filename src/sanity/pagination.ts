import type { PostKind } from "./kinds";

export const postsPerPage = 8;

export function newsPageCount(total: number): number {
  if (total <= 0) return 1;
  return Math.ceil(total / postsPerPage);
}

export function newsPagePath(page: number): string {
  if (page <= 1) return "/nea/";
  return `/nea/selida/${page}/`;
}

export function newsKindPath(kind: PostKind): string {
  return `/nea/eidos/${kind}/`;
}

export function newsPageSlice<T>(items: T[], page: number): T[] {
  const start = (page - 1) * postsPerPage;
  return items.slice(start, start + postsPerPage);
}
