import rss from '@astrojs/rss';
import { getPhotoFeedItems } from '../../lib/photos';

export async function GET(context) {
  return rss({
    title: 'Street Art Gallery',
    description: 'Galleries of nice street art paintings found in real life.',
    site: context.site,
    items: await getPhotoFeedItems('streetarts', context.site),
  });
}