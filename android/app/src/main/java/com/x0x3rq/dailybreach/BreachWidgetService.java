package com.x0x3rq.dailybreach;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.TypedValue;
import android.view.Gravity;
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
        int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
        if (intent != null) {
            Uri data = intent.getData();
            if (data != null) {
                String last = data.getLastPathSegment();
                if (last != null) {
                    try {
                        widgetId = Integer.parseInt(last);
                    } catch (NumberFormatException ignored) {
                        // Sin id válido se usa el tamaño estándar.
                    }
                }
            }
        }
        return new StoryFactory(getApplicationContext(), widgetId);
    }

    private static final class StoryFactory implements RemoteViewsFactory {
        private final Context context;
        private final int widgetId;
        private List<WidgetStory> stories = Collections.emptyList();
        private int mode = BreachWidgetProvider.MODE_STANDARD;
        private int heightDp = BreachWidgetProvider.DEFAULT_HEIGHT_DP;
        private float fontScale = 1f;

        StoryFactory(Context context, int widgetId) {
            this.context = context;
            this.widgetId = widgetId;
        }

        @Override
        public void onCreate() {
            // Nada que inicializar.
        }

        @Override
        public void onDataSetChanged() {
            stories = WidgetRepository.loadCached(context);
            fontScale = context.getResources().getConfiguration().fontScale;
            if (fontScale <= 0f) {
                fontScale = 1f;
            }
            if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                int width = BreachWidgetProvider.resolveWidthDp(context, widgetId);
                heightDp = BreachWidgetProvider.resolveHeightDp(context, widgetId);
                mode = BreachWidgetProvider.modeForSize(width, heightDp);
            } else {
                heightDp = BreachWidgetProvider.DEFAULT_HEIGHT_DP;
                mode = BreachWidgetProvider.MODE_STANDARD;
            }
        }

        @Override
        public void onDestroy() {
            stories = Collections.emptyList();
        }

        @Override
        public int getCount() {
            return visibleCount();
        }

        private int visibleCount() {
            return Math.min(BreachWidgetProvider.MAX_ITEMS, stories.size());
        }

        /**
         * StackView (modo ITEMS_SLIDE_DOWN) avanza con showNext() al deslizar hacia
         * abajo y retrocede con showPrevious() al deslizar hacia arriba, y no expone
         * API para invertirlo. Para que el gesto natural sea el contrario (deslizar
         * hacia ARRIBA = siguiente noticia, hacia ABAJO = anterior), el adaptador
         * sirve las noticias en el orden [0, n-1, n-2, ..., 1] con loopViews=true:
         * showPrevious() (swipe arriba) recorre 0 -> 1 -> 2 -> ... y showNext()
         * (swipe abajo) recorre el camino inverso.
         */
        private int storyIndexForPosition(int position, int count) {
            if (count <= 1) {
                return 0;
            }
            return position == 0 ? 0 : count - position;
        }

        @Override
        public RemoteViews getViewAt(int position) {
            int count = visibleCount();
            if (position < 0 || position >= count) {
                return null;
            }
            int storyIndex = storyIndexForPosition(position, count);
            WidgetStory story = stories.get(storyIndex);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_item);
            applyResponsiveLayout(views);

            Locale spanish = Locale.forLanguageTag("es-ES");
            views.setTextViewText(R.id.widget_item_category, story.category.toUpperCase(spanish));
            views.setTextViewText(R.id.widget_item_kicker, story.relevance.toUpperCase(spanish));
            views.setTextColor(R.id.widget_item_kicker, kickerColor(story.relevance));
            views.setTextViewText(R.id.widget_item_title, story.title);
            views.setTextViewText(R.id.widget_item_source, story.source);

            int[] dots = {
                    R.id.widget_dot_0,
                    R.id.widget_dot_1,
                    R.id.widget_dot_2,
                    R.id.widget_dot_3,
                    R.id.widget_dot_4
            };
            int total = Math.max(count, 1);
            for (int i = 0; i < dots.length; i++) {
                if (i >= total) {
                    views.setViewVisibility(dots[i], View.GONE);
                } else {
                    views.setViewVisibility(dots[i], View.VISIBLE);
                    views.setImageViewResource(
                            dots[i],
                            i == storyIndex ? R.drawable.widget_dot_active : R.drawable.widget_dot_inactive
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

        private void applyResponsiveLayout(RemoteViews views) {
            boolean showKicker;
            boolean showSource;
            boolean showDots;
            int titleSizeSp;
            int padLeft;
            int padTop;
            int padRight;
            int padBottom;

            switch (mode) {
                case BreachWidgetProvider.MODE_TINY:
                    showKicker = false;
                    showSource = false;
                    showDots = false;
                    titleSizeSp = 15;
                    padLeft = 8;
                    padTop = 4;
                    padRight = 8;
                    padBottom = 4;
                    break;
                case BreachWidgetProvider.MODE_COMPACT:
                    showKicker = true;
                    showSource = false;
                    showDots = false;
                    titleSizeSp = 17;
                    padLeft = 10;
                    padTop = 8;
                    padRight = 10;
                    padBottom = 8;
                    break;
                case BreachWidgetProvider.MODE_LARGE:
                    showKicker = true;
                    showSource = true;
                    showDots = true;
                    titleSizeSp = 19;
                    padLeft = 12;
                    padTop = 10;
                    padRight = 8;
                    padBottom = 10;
                    break;
                default:
                    showKicker = true;
                    showSource = true;
                    showDots = true;
                    titleSizeSp = 18;
                    padLeft = 10;
                    padTop = 8;
                    padRight = 6;
                    padBottom = 8;
                    break;
            }

            views.setViewVisibility(R.id.widget_item_kicker_row, showKicker ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_item_source, showSource ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_dots, showDots ? View.VISIBLE : View.GONE);
            views.setTextViewTextSize(R.id.widget_item_title, TypedValue.COMPLEX_UNIT_SP, titleSizeSp);
            views.setInt(R.id.widget_item_title, "setMaxLines", maxTitleLines(titleSizeSp));
            views.setInt(
                    R.id.widget_item_title,
                    "setGravity",
                    mode == BreachWidgetProvider.MODE_TINY
                            ? Gravity.CENTER_VERTICAL | Gravity.START
                            : Gravity.TOP | Gravity.START
            );
            views.setViewPadding(
                    R.id.widget_item_root,
                    dp(padLeft),
                    dp(padTop),
                    dp(padRight),
                    dp(padBottom)
            );
        }

        private int maxTitleLines(int titleSizeSp) {
            int outer = BreachWidgetProvider.outerPaddingDp(mode);
            int header = mode == BreachWidgetProvider.MODE_LARGE ? 20 : 0;
            int itemPadding;
            int extraLines;
            switch (mode) {
                case BreachWidgetProvider.MODE_TINY:
                    itemPadding = 4;
                    extraLines = 0;
                    break;
                case BreachWidgetProvider.MODE_COMPACT:
                    itemPadding = 8;
                    extraLines = 16;
                    break;
                case BreachWidgetProvider.MODE_LARGE:
                    itemPadding = 10;
                    extraLines = 30;
                    break;
                default:
                    itemPadding = 8;
                    extraLines = 30;
                    break;
            }
            float available = heightDp - (2 * outer) - header - (2 * itemPadding) - extraLines;
            float lineHeight = (titleSizeSp * 1.28f * fontScale) + 1f;
            int lines = (int) Math.floor(available / lineHeight);
            return Math.max(1, Math.min(12, lines));
        }

        private int dp(int value) {
            return Math.round(value * context.getResources().getDisplayMetrics().density);
        }

        private int kickerColor(String relevance) {
            String value = relevance == null ? "" : relevance.trim().toLowerCase(Locale.forLanguageTag("es-ES"));
            if (value.startsWith("cr")) {
                return context.getColor(R.color.coral);
            }
            if (value.startsWith("al")) {
                return context.getColor(R.color.amber);
            }
            if (value.startsWith("me")) {
                return context.getColor(R.color.sky);
            }
            if (value.startsWith("in")) {
                return context.getColor(R.color.green);
            }
            return context.getColor(R.color.slate);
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
