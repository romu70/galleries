import rss from '@astrojs/rss';
import { getPhotoFeedItems } from '../../lib/photos';

export async function GET(context) {
  return rss({
    title: 'Fonts Gallery',
    description: 'Galleries of nice fonts found in real life.',
    site: context.site,
    items: await getPhotoFeedItems('fonts', context.site),
  });
}