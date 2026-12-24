package com.x0x3rq.dailybreach;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.Calendar;

/** Programa la actualización diaria del widget a las 07:00, hora local del teléfono. */
final class WidgetAlarmScheduler {
    static final int UPDATE_HOUR = 7;
    private static final int REQUEST_CODE = 7001;

    private WidgetAlarmScheduler() {
    }

    static void scheduleNext(Context context) {
        Context app = context.getApplicationContext();
        AlarmManager alarmManager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }

        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, UPDATE_HOUR);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) {
            next.add(Calendar.DAY_OF_YEAR, 1);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(
                app,
                REQUEST_CODE,
                new Intent(app, WidgetAlarmReceiver.class),
                flags
        );

        try {
            // setAndAllowWhileIdle funciona en Doze sin permisos especiales ni
            // exact-alarm; puede dispararse unos minutos después de las 07:00.
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
        } catch (SecurityException ignored) {
            alarmManager.set(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
        }
    }

    static void cancel(Context context) {
        Context app = context.getApplicationContext();
        AlarmManager alarmManager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getBroadcast(
                app,
                REQUEST_CODE,
                new Intent(app, WidgetAlarmReceiver.class),
                flags
        );
        alarmManager.cancel(pending);
    }
}
