package com.x0x3rq.dailybreach;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.widget.Button;
import android.widget.Toast;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        Button pinButton = findViewById(R.id.button_pin_widget);
        pinButton.setOnClickListener(view -> pinWidget());

        Button refreshButton = findViewById(R.id.button_refresh);
        refreshButton.setOnClickListener(view -> {
            WidgetRepository.refreshAsync(getApplicationContext());
            Toast.makeText(this, "Actualizando el widget…", Toast.LENGTH_SHORT).show();
        });

        // Si el widget ya está en la pantalla de inicio, asegura la alarma diaria.
        if (AppWidgetManager.getInstance(this)
                .getAppWidgetIds(new ComponentName(this, BreachWidgetProvider.class)).length > 0) {
            WidgetAlarmScheduler.scheduleNext(this);
        }
    }

    private void pinWidget() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        if (manager.isRequestPinAppWidgetSupported()) {
            ComponentName provider = new ComponentName(this, BreachWidgetProvider.class);
            manager.requestPinAppWidget(provider, null, null);
            return;
        }
        Toast.makeText(
                this,
                "Añade el widget desde la pantalla de inicio: mantén pulsado un hueco → Widgets → The Daily Breach",
                Toast.LENGTH_LONG
        ).show();
    }
}
