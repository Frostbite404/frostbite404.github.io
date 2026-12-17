import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const writeups = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/writeups' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    category: z.enum(['web-application', 'active-directory', 'cloud-security', 'tryhackme', 'ctf', 'car-hacking']),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
    series: z.string().optional(),
    seriesPart: z.coerce.number().optional(),
  }),
});

export const collections = { writeups };
