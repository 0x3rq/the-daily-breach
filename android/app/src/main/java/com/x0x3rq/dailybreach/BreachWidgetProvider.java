package com.x0x3rq.dailybreach;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Widget de inicio con las 5 noticias más importantes del día.
 * - Cada mañana a las 07:00 (hora local) WidgetAlarmReceiver refresca el JSON.
 * - El StackView permite deslizar hacia abajo para la siguiente noticia y
 *   hacia arriba para volver a la anterior.
 * - Es redimensionable: según el alto/ancho disponible oculta el encabezado,
 *   la fuente y los puntos para dejar casi todo el espacio al titular, o
 *   muestra la cabecera completa cuando hay sitio de sobra.
 * - Cada noticia muestra a la derecha 5 puntos en tamaño estándar/grande; el
 *   oscuro indica la posición actual.
 * - Al tocar el titular se abre la noticia en la portada (resumen IA) y desde
 *   allí el titular enlaza a la noticia original.
 */
public class BreachWidgetProvider extends AppWidgetProvider {
    static final int MAX_ITEMS = 5;

    static final int MODE_TINY = 0;
    static final int MODE_COMPACT = 1;
    static final int MODE_STANDARD = 2;
    static final int MODE_LARGE = 3;

    static final int DEFAULT_WIDTH_DP = 250;
    static final int DEFAULT_HEIGHT_DP = 180;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAllWidgets(context);
        WidgetAlarmScheduler.scheduleNext(context);
        WidgetRepository.refreshAsync(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            Bundle newOptions
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        Context app = context.getApplicationContext();
        String label = WidgetRepository.cachedLabel(app);
        appWidgetManager.updateAppWidget(appWidgetId, buildViews(app, appWidgetId, label));
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_stack);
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
        int mode = resolveMode(context, widgetId);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_breach);

        int outerPadding = dp(context, outerPaddingDp(mode));
        views.setViewPadding(R.id.widget_root, outerPadding, outerPadding, outerPadding, outerPadding);
        views.setViewVisibility(R.id.widget_header, mode == MODE_LARGE ? View.VISIBLE : View.GONE);

        Intent serviceIntent = new Intent(context, BreachWidgetService.class);
        serviceIntent.setData(Uri.parse("dailybreach://widget/" + widgetId));
        views.setRemoteAdapter(R.id.widget_stack, serviceIntent);
        views.setEmptyView(R.id.widget_stack, R.id.widget_empty);
        views.setTextViewText(R.id.widget_updated, label == null || label.isEmpty() ? "Top 5" : label);

        String updateName = UpdateManager.cachedLatestName(context);
        if (updateName == null || updateName.isEmpty()) {
            views.setViewVisibility(R.id.widget_update, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_update, View.VISIBLE);
            views.setTextViewText(R.id.widget_update, "Actualizar " + updateName);
            Intent updateIntent = new Intent(context, MainActivity.class);
            updateIntent.putExtra(MainActivity.EXTRA_OPEN_UPDATE, true);
            updateIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int updateFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                updateFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent updatePending = PendingIntent.getActivity(context, 2, updateIntent, updateFlags);
            views.setOnClickPendingIntent(R.id.widget_update, updatePending);
        }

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

    static int resolveMode(Context context, int widgetId) {
        int width = resolveWidthDp(context, widgetId);
        int height = resolveHeightDp(context, widgetId);
        return modeForSize(width, height);
    }

    static int resolveWidthDp(Context context, int widgetId) {
        return resolveDimensionDp(context, widgetId, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, DEFAULT_WIDTH_DP);
    }

    static int resolveHeightDp(Context context, int widgetId) {
        return resolveDimensionDp(context, widgetId, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, DEFAULT_HEIGHT_DP);
    }

    private static int resolveDimensionDp(Context context, int widgetId, String option, int fallback) {
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            return fallback;
        }
        try {
            Bundle options = AppWidgetManager.getInstance(context).getAppWidgetOptions(widgetId);
            if (options != null) {
                int value = options.getInt(option, 0);
                if (value > 0) {
                    return value;
                }
            }
        } catch (RuntimeException ignored) {
            // El widget puede haberse eliminado mientras se consultaban sus opciones.
        }
        return fallback;
    }

    static int modeForSize(int widthDp, int heightDp) {
        if (heightDp < 90) {
            return MODE_TINY;
        }
        if (heightDp < 165 || widthDp < 180) {
            return MODE_COMPACT;
        }
        if (heightDp < 240 || widthDp < 240) {
            return MODE_STANDARD;
        }
        return MODE_LARGE;
    }

    static int outerPaddingDp(int mode) {
        if (mode == MODE_TINY) {
            return 4;
        }
        if (mode == MODE_LARGE) {
            return 10;
        }
        return 8;
    }

    private static int dp(Context context, int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }
}
