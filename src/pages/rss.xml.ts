import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { site } from '../data/site';
import { categoryFromId, getWriteups, slugFromId } from '../lib/content';

export async function GET(context: APIContext) {
  const writeups = await getWriteups();

  return rss({
    title: `${site.name} — Security Notes`,
    description: site.description,
    site: context.site ?? site.url,
    items: writeups.map((entry) => ({
      title: entry.data.title,
      description: entry.data.description,
      pubDate: entry.data.date,
      link: `/work/${categoryFromId(entry)}/${slugFromId(entry)}/`,
    })),
    customData: '<language>en-us</language>',
  });
}
