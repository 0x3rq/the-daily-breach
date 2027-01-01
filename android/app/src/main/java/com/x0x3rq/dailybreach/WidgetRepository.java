package com.x0x3rq.dailybreach;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Descarga https://0x3rq.github.io/the-daily-breach/widget.json (top 5 diario),
 * lo guarda en SharedPreferences y avisa al widget para que se redibuje.
 */
final class WidgetRepository {
    static final String FEED_URL = "https://0x3rq.github.io/the-daily-breach/widget.json";

    private static final String PREFS = "daily_breach_widget";
    private static final String KEY_ITEMS = "items_json";
    private static final String KEY_LABEL = "updated_label";

    private WidgetRepository() {
    }

    static List<WidgetStory> loadCached(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_ITEMS, "");
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyList();
        }
        return parseItems(raw);
    }

    static String cachedLabel(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return prefs.getString(KEY_LABEL, "");
    }

    static List<WidgetStory> parseItems(String raw) {
        List<WidgetStory> items = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                String url = item.optString("url", "");
                String title = item.optString("titulo_es", "");
                if (url.isEmpty() || title.isEmpty()) {
                    continue;
                }
                items.add(new WidgetStory(
                        item.optString("id", ""),
                        title,
                        item.optString("resumen_es", ""),
                        item.optString("fuente", ""),
                        item.optString("relevancia", ""),
                        item.optString("categoria", ""),
                        url
                ));
            }
        } catch (Exception ignored) {
            // JSON corrupto: se ignora y se conserva la caché anterior.
        }
        return items;
    }

    static void refreshAsync(Context context) {
        refreshAsync(context, null);
    }

    /**
     * Descarga widget.json en un hilo secundario, actualiza la caché, redibuja
     * todos los widgets en el hilo principal y ejecuta `onFinished` (si se
     * indica) para cerrar un `goAsync()` de BroadcastReceiver. Si la descarga
     * falla se mantiene la última caché disponible.
     */
    static void refreshAsync(Context context, final Runnable onFinished) {
        final Context app = context.getApplicationContext();
        Thread thread = new Thread(() -> {
            boolean success = false;
            try {
                String body = download(FEED_URL);
                JSONObject root = new JSONObject(body);
                JSONArray items = root.optJSONArray("items");
                if (items != null && items.length() > 0) {
                    String label = "Actualizado " + new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                    SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                    prefs.edit()
                            .putString(KEY_ITEMS, items.toString())
                            .putString(KEY_LABEL, label)
                            .apply();
                    success = true;
                    UpdateManager.checkAndCache(app);
                }
            } catch (Exception ignored) {
                // Sin red o JSON inválido: se conserva la última edición guardada.
            }
            final boolean downloaded = success;
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    if (downloaded) {
                        BreachWidgetProvider.updateAllWidgets(app);
                    }
                } finally {
                    if (onFinished != null) {
                        onFinished.run();
                    }
                }
            });
        }, "daily-breach-widget-fetch");
        thread.setDaemon(true);
        thread.start();
    }

    private static String download(String url) throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setRequestProperty("User-Agent", "TheDailyBreachWidget/1.2");
            connection.setRequestProperty("Accept", "application/json");
            connection.setInstanceFollowRedirects(true);
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code);
            }
            try (InputStream in = connection.getInputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                StringBuilder body = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    body.append(line);
                }
                return body.toString();
            }
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }
}
