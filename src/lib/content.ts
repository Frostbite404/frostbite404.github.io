import { getCollection, type CollectionEntry } from 'astro:content';
import type { CategorySlug } from '../data/categories';

export type Writeup = CollectionEntry<'writeups'>;

export async function getWriteups(): Promise<Writeup[]> {
  const entries = await getCollection('writeups', ({ data }) => !data.draft);
  return entries.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

export function categoryFromId(entry: Writeup): CategorySlug {
  return entry.id.split('/')[0] as CategorySlug;
}

export function slugFromId(entry: Writeup): string {
  return entry.id.split('/').slice(1).join('/');
}

export function writeupUrl(entry: Writeup): string {
  return `/work/${categoryFromId(entry)}/${slugFromId(entry)}`;
}

export function readingTime(entry: Writeup): number {
  const body = entry.body ?? '';
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
