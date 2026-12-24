package com.x0x3rq.dailybreach;

import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

/** Tras reiniciar el teléfono o actualizar la app, reprograma la alarma de las 07:00. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        boolean hasWidget = AppWidgetManager.getInstance(context)
                .getAppWidgetIds(new ComponentName(context, BreachWidgetProvider.class)).length > 0;
        if (hasWidget) {
            WidgetAlarmScheduler.scheduleNext(context);
            PendingResult pendingResult = goAsync();
            WidgetRepository.refreshAsync(context, pendingResult::finish);
        }
    }
}
