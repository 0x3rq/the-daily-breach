package com.x0x3rq.dailybreach;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** A las 07:00 descarga las noticias nuevas y reprograma la alarma del día siguiente. */
public class WidgetAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        WidgetAlarmScheduler.scheduleNext(context);
        PendingResult pendingResult = goAsync();
        WidgetRepository.refreshAsync(context, pendingResult::finish);
    }
}
