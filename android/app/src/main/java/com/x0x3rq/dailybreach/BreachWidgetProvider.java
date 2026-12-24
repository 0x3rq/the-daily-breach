package com.x0x3rq.dailybreach;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

/**
 * Widget de inicio con las 5 noticias más importantes del día.
 * - Cada mañana a las 07:00 (hora local) WidgetAlarmReceiver refresca el JSON.
 * - El StackView permite deslizar hacia arriba/abajo entre las 5 noticias.
 * - Cada noticia muestra a la derecha 5 puntos; el oscuro indica la posición actual.
 * - Al tocar el titular se abre la noticia en la portada (resumen IA) y desde
 *   allí el titular enlaza a la noticia original.
 */
public class BreachWidgetProvider extends AppWidgetProvider {
    static final int MAX_ITEMS = 5;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAllWidgets(context);
        WidgetAlarmScheduler.scheduleNext(context);
        WidgetRepository.refreshAsync(context);
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        WidgetAlarmScheduler.scheduleNext(context);
    }

    @Override
    public void onDisabled(Context context) {
        super.onDisabled(context);
        WidgetAlarmScheduler.cancel(context);
    }

    static void updateAllWidgets(Context context) {
        Context app = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(app);
        ComponentName component = new ComponentName(app, BreachWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids == null || ids.length == 0) {
            return;
        }

        String label = WidgetRepository.cachedLabel(app);

        for (int widgetId : ids) {
            RemoteViews views = buildViews(app, widgetId, label);
            manager.updateAppWidget(widgetId, views);
        }
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_stack);
    }

    private static RemoteViews buildViews(Context context, int widgetId, String label) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_breach);

        Intent serviceIntent = new Intent(context, BreachWidgetService.class);
        serviceIntent.setData(Uri.parse("dailybreach://widget/" + widgetId));
        views.setRemoteAdapter(R.id.widget_stack, serviceIntent);
        views.setEmptyView(R.id.widget_stack, R.id.widget_empty);
        views.setTextViewText(R.id.widget_updated, label == null || label.isEmpty() ? "Top 5" : label);

        Intent clickIntent = new Intent(context, WidgetClickReceiver.class);
        clickIntent.setAction(WidgetClickReceiver.ACTION_OPEN_ARTICLE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent clickTemplate = PendingIntent.getBroadcast(context, 0, clickIntent, flags);
        views.setPendingIntentTemplate(R.id.widget_stack, clickTemplate);

        return views;
    }
}
