export const recordKinds = ['goal', 'milestone', 'certification', 'question', 'alert', 'progress'] as const;
export type RecordKind = typeof recordKinds[number];
export type CareerRecord = { id: string; kind: RecordKind; title: string; detail: string; done: boolean; due: string };
export function validRecord(value: unknown): value is CareerRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.id) && recordKinds.includes(v.kind as RecordKind) && typeof v.title === 'string' && v.title.trim().length > 0 && v.title.length <= 200 && typeof v.detail === 'string' && v.detail.length <= 8000 && typeof v.done === 'boolean' && typeof v.due === 'string' && (v.due === '' || /^\d{4}-\d{2}-\d{2}$/.test(v.due));
}
