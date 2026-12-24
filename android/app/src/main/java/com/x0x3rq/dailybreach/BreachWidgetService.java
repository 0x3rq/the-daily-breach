package com.x0x3rq.dailybreach;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Adaptador del StackView del widget: una página por noticia. */
public class BreachWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new StoryFactory(getApplicationContext());
    }

    private static final class StoryFactory implements RemoteViewsFactory {
        private final Context context;
        private List<WidgetStory> stories = Collections.emptyList();

        StoryFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            // Nada que inicializar.
        }

        @Override
        public void onDataSetChanged() {
            stories = WidgetRepository.loadCached(context);
        }

        @Override
        public void onDestroy() {
            stories = Collections.emptyList();
        }

        @Override
        public int getCount() {
            return stories.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= stories.size()) {
                return null;
            }
            WidgetStory story = stories.get(position);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_item);

            String kicker = (story.relevance + " · " + story.category).toUpperCase(Locale.forLanguageTag("es-ES"));
            views.setTextViewText(R.id.widget_item_kicker, kicker);
            views.setTextViewText(R.id.widget_item_title, story.title);
            views.setTextViewText(R.id.widget_item_source, story.source);

            int[] dots = {
                    R.id.widget_dot_0,
                    R.id.widget_dot_1,
                    R.id.widget_dot_2,
                    R.id.widget_dot_3,
                    R.id.widget_dot_4
            };
            int total = Math.min(BreachWidgetProvider.MAX_ITEMS, Math.max(stories.size(), 1));
            for (int i = 0; i < dots.length; i++) {
                if (i >= total) {
                    views.setViewVisibility(dots[i], View.GONE);
                } else {
                    views.setViewVisibility(dots[i], View.VISIBLE);
                    views.setImageViewResource(
                            dots[i],
                            i == position ? R.drawable.widget_dot_active : R.drawable.widget_dot_inactive
                    );
                }
            }

            Intent fillIn = new Intent();
            fillIn.setData(Uri.parse(story.url));
            fillIn.putExtra("url", story.url);
            views.setOnClickFillInIntent(R.id.widget_item_root, fillIn);
            views.setOnClickFillInIntent(R.id.widget_item_title, fillIn);
            return views;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
